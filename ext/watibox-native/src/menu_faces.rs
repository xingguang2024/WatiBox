//! The menu-bar faces, as one status item holding a strip of overlapping
//! avatars (Hoy-style), with per-face tooltips and a shake on new messages.
//!
//! NSH's `Tray` is a single item and AppKit only answers on the main thread, so
//! every call is queued onto the main queue. The strip is a custom `NSView`
//! drawing the circles, with one `NSTextField` label per face on top: that is
//! how the initials get drawn without CoreText.
//!
//! TS sends `id|hue|initial|name` per line; a click comes back as JSON with the
//! face's screen rect.

use std::cell::{Cell, RefCell};
use std::ffi::c_void;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;

use dispatch2::DispatchQueue;
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::{define_class, msg_send, AllocAnyThread, DefinedClass, MainThreadOnly};
use objc2_app_kit::{
    NSBezierPath, NSColor, NSEvent, NSFont, NSScreen, NSStatusBar, NSStatusItem, NSTextAlignment,
    NSTextField, NSToolTipTag, NSTrackingArea, NSTrackingAreaOptions, NSView,
};
use objc2_foundation::{MainThreadMarker, NSPoint, NSRect, NSSize, NSString};

const DIAMETER: f64 = 20.0;
const PITCH: f64 = 19.0;
const PAD: f64 = 2.0;
const HEIGHT: f64 = 22.0;

#[derive(Clone)]
struct Face {
    id: String,
    hue: f64,
    initial: String,
    name: String,
}

impl Face {
    fn signature(&self) -> String {
        format!("{}|{:.0}|{}|{}", self.id, self.hue, self.initial, self.name)
    }
}

static IDS: Mutex<Vec<String>> = Mutex::new(Vec::new());
static CLICKS: Mutex<Vec<String>> = Mutex::new(Vec::new());
static COUNT: AtomicU32 = AtomicU32::new(0);

fn face_x(index: usize) -> f64 {
    PAD + index as f64 * PITCH
}

fn width_for(count: usize) -> f64 {
    if count == 0 {
        0.0
    } else {
        PAD * 2.0 + DIAMETER + PITCH * (count as f64 - 1.0)
    }
}

fn index_at(x: f64, count: usize) -> Option<usize> {
    if count == 0 {
        return None;
    }
    let index = ((x - PAD) / PITCH).floor();
    if index < 0.0 || index as usize >= count {
        None
    } else {
        Some(index as usize)
    }
}

// --- the strip view ----------------------------------------------------------

struct StripIvars {
    faces: RefCell<Vec<Face>>,
    /** One label per face, kept so the initials sit on the circles. */
    labels: RefCell<Vec<Retained<NSTextField>>>,
    /** (index, dx) while a face shakes; TS runs the frames. */
    shake: Cell<Option<(usize, f64)>>,
}

define_class!(
    #[unsafe(super(NSView))]
    #[name = "WatiFaceStrip"]
    #[ivars = StripIvars]
    struct StripView;

    impl StripView {
        #[unsafe(method(drawRect:))]
        fn draw(&self, _dirty: NSRect) {
            let faces = self.ivars().faces.borrow();
            let shake = self.ivars().shake.get();

            for (index, face) in faces.iter().enumerate() {
                let dx = match shake {
                    Some((i, offset)) if i == index => offset,
                    _ => 0.0,
                };
                let rect = NSRect::new(
                    NSPoint::new(face_x(index) + dx, (HEIGHT - DIAMETER) / 2.0),
                    NSSize::new(DIAMETER, DIAMETER),
                );

                // Same values as the panel's avatarColors(): hsl(h 18% 90%).
                let (r, g, b) = hsl_to_rgb(face.hue, 0.18, 0.90);
                NSColor::colorWithSRGBRed_green_blue_alpha(r, g, b, 1.0).setFill();
                NSBezierPath::bezierPathWithOvalInRect(rect).fill();

                // Ring in the menu bar's colour: overlapping faces stay apart.
                NSColor::colorWithSRGBRed_green_blue_alpha(1.0, 1.0, 1.0, 0.85).setStroke();
                let ring = NSBezierPath::bezierPathWithOvalInRect(rect);
                ring.setLineWidth(1.2);
                ring.stroke();
            }
        }

        #[unsafe(method(hitTest:))]
        fn hit_test(&self, point: NSPoint) -> *mut NSView {
            // Keep presses on the labels for the strip itself.
            let bounds = self.bounds();
            if point.x >= 0.0
                && point.y >= 0.0
                && point.x <= bounds.size.width
                && point.y <= bounds.size.height
            {
                self as *const Self as *mut NSView
            } else {
                std::ptr::null_mut()
            }
        }

        #[unsafe(method(mouseDown:))]
        fn mouse_down(&self, event: &NSEvent) {
            let point = self.convertPoint_fromView(event.locationInWindow(), None);
            let count = self.ivars().faces.borrow().len();
            let Some(index) = index_at(point.x, count) else {
                return;
            };
            let Some(id) = IDS.lock().ok().and_then(|ids| ids.get(index).cloned()) else {
                return;
            };

            let mut x = 0.0f64;
            let mut y = 0.0f64;
            let mut h = 0.0f64;
            if let (Some(window), Some(mtm)) = (self.window(), MainThreadMarker::new()) {
                let frame = window.frame();
                let screen_h = NSScreen::screens(mtm)
                    .iter()
                    .next()
                    .map(|screen| screen.frame().size.height)
                    .unwrap_or(0.0);
                x = frame.origin.x + face_x(index);
                // AppKit is bottom-left; NSH's bounds are top-left, y down.
                y = screen_h - (frame.origin.y + frame.size.height);
                h = frame.size.height;
            }

            if let Ok(mut queue) = CLICKS.lock() {
                queue.push(format!(
                    r#"{{"id":{},"x":{x:.1},"y":{y:.1},"w":{DIAMETER:.1},"h":{h:.1}}}"#,
                    json_string(&id)
                ));
            }
        }

        #[unsafe(method(view:stringForToolTip:point:userData:))]
        fn tooltip(
            &self,
            _view: &NSView,
            _tag: NSToolTipTag,
            _point: NSPoint,
            data: *mut c_void,
        ) -> *mut NSString {
            // userData is the face index + 1 (null means "no data").
            let index = data as usize;
            let faces = self.ivars().faces.borrow();
            let name = index
                .checked_sub(1)
                .and_then(|i| faces.get(i))
                .map(|f| f.name.clone())
                .unwrap_or_default();
            Retained::autorelease_return(NSString::from_str(&name))
        }
    }
);

impl StripView {
    fn new(mtm: MainThreadMarker, frame: NSRect) -> Retained<Self> {
        let this = Self::alloc(mtm).set_ivars(StripIvars {
            faces: RefCell::new(Vec::new()),
            labels: RefCell::new(Vec::new()),
            shake: Cell::new(None),
        });
        unsafe { msg_send![super(this), initWithFrame: frame] }
    }

    fn render(&self, mtm: MainThreadMarker, faces: Vec<Face>) {
        let count = faces.len();
        let frame = NSRect::new(
            NSPoint::new(0.0, 0.0),
            NSSize::new(width_for(count), HEIGHT),
        );
        self.setFrame(frame);

        // Labels: one per face, centred on its circle.
        for label in self.ivars().labels.borrow_mut().drain(..) {
            label.removeFromSuperview();
        }

        let mut labels = Vec::with_capacity(count);
        for (index, face) in faces.iter().enumerate() {
            let label = NSTextField::labelWithString(&NSString::from_str(&face.initial), mtm);
            label.setFont(Some(&NSFont::boldSystemFontOfSize(9.0)));
            // hsl(h 14% 36%), the ink the panel puts on its avatars.
            let (lr, lg, lb) = hsl_to_rgb(face.hue, 0.14, 0.36);
            label.setTextColor(Some(&NSColor::colorWithSRGBRed_green_blue_alpha(lr, lg, lb, 1.0)));
            label.setAlignment(NSTextAlignment::Center);
            // Measure the text, then centre that box in the circle: a 20pt-tall
            // text field puts the glyphs off-centre.
            label.sizeToFit();
            let text_size = label.frame().size;
            label.setFrame(NSRect::new(
                NSPoint::new(
                    face_x(index) + (DIAMETER - text_size.width) / 2.0,
                    (HEIGHT - text_size.height) / 2.0,
                ),
                text_size,
            ));
            self.addSubview(&label);
            labels.push(label);
        }

        *self.ivars().labels.borrow_mut() = labels;
        *self.ivars().faces.borrow_mut() = faces;
        self.setNeedsDisplay(true);
    }

    fn set_shake(&self, index: usize, offset: f64) {
        self.ivars().shake.set(Some((index, offset)));
        // Move the label with its circle.
        if let Some(label) = self.ivars().labels.borrow().get(index) {
            let frame = label.frame();
            label.setFrameOrigin(NSPoint::new(
                face_x(index) + (DIAMETER - frame.size.width) / 2.0 + offset,
                frame.origin.y,
            ));
        }
        self.setNeedsDisplay(true);
    }
}

// --- the status item ---------------------------------------------------------

struct Strip {
    item: Retained<NSStatusItem>,
    view: Retained<StripView>,
    faces: Vec<Face>,
    signature: String,
}

thread_local! {
    static STRIP: RefCell<Option<Strip>> = const { RefCell::new(None) };
}

pub fn set(spec: String) -> bool {
    let faces = parse(&spec);

    if let Ok(mut ids) = IDS.lock() {
        *ids = faces.iter().map(|f| f.id.clone()).collect();
    }

    let signature: String = faces.iter().map(Face::signature).collect::<Vec<_>>().join("\n");

    DispatchQueue::main().exec_async(move || {
        if let Some(mtm) = MainThreadMarker::new() {
            apply(mtm, faces, signature);
        }
    });

    true
}

fn apply(mtm: MainThreadMarker, faces: Vec<Face>, signature: String) {
    STRIP.with(|cell| {
        let mut slot = cell.borrow_mut();

        if slot.as_ref().is_some_and(|strip| strip.signature == signature) {
            COUNT.store(faces.len() as u32, Ordering::Relaxed);
            return;
        }

        if let Some(old) = slot.take() {
            NSStatusBar::systemStatusBar().removeStatusItem(&old.item);
        }

        if faces.is_empty() {
            COUNT.store(0, Ordering::Relaxed);
            return;
        }

        let width = width_for(faces.len());
        let item = NSStatusBar::systemStatusBar().statusItemWithLength(width);
        let Some(button) = item.button(mtm) else {
            return;
        };

        let view = StripView::new(
            mtm,
            NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(width, HEIGHT)),
        );

        // Tooltips: one rect per face, owned by the view.
        for index in 0..faces.len() {
            let rect = NSRect::new(
                NSPoint::new(face_x(index), 0.0),
                NSSize::new(PITCH, HEIGHT),
            );
            unsafe {
                view.addToolTipRect_owner_userData(rect, &*view as &AnyObject, (index + 1) as *mut c_void);
            }
        }

        let area = unsafe {
            NSTrackingArea::initWithRect_options_owner_userInfo(
                NSTrackingArea::alloc(),
                view.bounds(),
                NSTrackingAreaOptions::MouseMoved
                    | NSTrackingAreaOptions::ActiveAlways
                    | NSTrackingAreaOptions::InVisibleRect,
                Some(&*view as &AnyObject),
                None,
            )
        };
        view.addTrackingArea(&area);

        button.setImage(None);
        button.setTitle(&NSString::from_str(""));
        button.addSubview(&view);
        view.render(mtm, faces.clone());

        COUNT.store(faces.len() as u32, Ordering::Relaxed);
        *slot = Some(Strip { item, view, faces, signature });
    });
}

/// Redraws one face shifted by `offset` points: the TS side runs the frames.
pub fn shake(id: String, offset: f64) -> bool {
    DispatchQueue::main().exec_async(move || {
        STRIP.with(|cell| {
            let slot = cell.borrow();
            let Some(strip) = slot.as_ref() else {
                return;
            };
            let Some(index) = strip.faces.iter().position(|f| f.id == id) else {
                return;
            };
            strip.view.set_shake(index, offset);
        });
    });

    true
}

pub fn poll() -> String {
    CLICKS
        .lock()
        .ok()
        .and_then(|mut queue| {
            if queue.is_empty() {
                None
            } else {
                Some(queue.remove(0))
            }
        })
        .unwrap_or_default()
}

pub fn count() -> u32 {
    COUNT.load(Ordering::Relaxed)
}

pub fn clear() {
    if let Ok(mut ids) = IDS.lock() {
        ids.clear();
    }
    if let Ok(mut queue) = CLICKS.lock() {
        queue.clear();
    }

    DispatchQueue::main().exec_async(|| {
        STRIP.with(|cell| {
            if let Some(strip) = cell.borrow_mut().take() {
                NSStatusBar::systemStatusBar().removeStatusItem(&strip.item);
            }
        });
        COUNT.store(0, Ordering::Relaxed);
    });
}

fn parse(spec: &str) -> Vec<Face> {
    spec.lines()
        .filter(|line| !line.trim().is_empty())
        .filter_map(|line| {
            let mut parts = line.split('|');
            let id = parts.next()?.trim().to_owned();
            let hue = parts.next().and_then(|v| v.trim().parse::<f64>().ok()).unwrap_or(200.0);
            let initial = parts.next().unwrap_or("").trim().chars().take(2).collect::<String>();
            let name = parts.next().unwrap_or("").trim().to_owned();
            if id.is_empty() {
                None
            } else {
                Some(Face { id, hue, initial, name })
            }
        })
        .collect()
}

fn hsl_to_rgb(hue: f64, saturation: f64, lightness: f64) -> (f64, f64, f64) {
    let c = (1.0 - (2.0 * lightness - 1.0).abs()) * saturation;
    let h = hue.rem_euclid(360.0) / 60.0;
    let x = c * (1.0 - (h % 2.0 - 1.0).abs());

    let (r, g, b) = match h as i32 {
        0 => (c, x, 0.0),
        1 => (x, c, 0.0),
        2 => (0.0, c, x),
        3 => (0.0, x, c),
        4 => (x, 0.0, c),
        _ => (c, 0.0, x),
    };

    let m = lightness - c / 2.0;
    (r + m, g + m, b + m)
}

fn json_string(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 2);
    out.push('"');
    for ch in value.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            _ => out.push(ch),
        }
    }
    out.push('"');
    out
}
