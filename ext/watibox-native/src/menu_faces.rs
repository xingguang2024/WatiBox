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
use std::collections::HashMap;
use std::ffi::c_void;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;

use dispatch2::DispatchQueue;
use objc2::rc::Retained;
use objc2::runtime::AnyObject;
use objc2::{define_class, msg_send, AllocAnyThread, DefinedClass, MainThreadOnly};
use objc2_app_kit::{
    NSApplication, NSBackingStoreType, NSBezierPath, NSColor, NSEvent, NSEventType, NSFont, NSImage, NSPanel,
    NSScreen, NSStatusBar, NSStatusItem, NSTextAlignment, NSTextField, NSToolTipTag, NSTrackingArea,
    NSTrackingAreaOptions, NSView, NSWindowStyleMask,
};
use objc2_foundation::{MainThreadMarker, NSPoint, NSRect, NSSize, NSString};

const DIAMETER: f64 = 20.0;
const PITCH: f64 = 19.0;
const PAD: f64 = 2.0;
const HEIGHT: f64 = 22.0;
/// The tray glyph sits in the same item, to the left of the faces.
const ICON: f64 = 20.0;
/// Breathing room between the glyph, the count and the faces.
const GAP: f64 = 5.0;

#[derive(Clone)]
struct Face {
    id: String,
    hue: f64,
    initial: String,
    name: String,
    /// Circle fill and label ink, as the panel's avatarColors() computed them.
    bg: (f64, f64, f64),
    fg: (f64, f64, f64),
}

impl Face {
    fn signature(&self) -> String {
        format!(
            "{}|{:.0}|{}|{}|{:.3},{:.3},{:.3}|{:.3},{:.3},{:.3}",
            self.id, self.hue, self.initial, self.name, self.bg.0, self.bg.1, self.bg.2, self.fg.0,
            self.fg.1, self.fg.2
        )
    }
}

/// Contact pictures by conversation id: a local file path, written by TS once
/// the bytes are in the media cache and read at draw time. `NSImage` itself
/// is only built on the main thread (in `draw`). At most a handful of faces
/// are ever on screen, so a Vec behind a mutex is the whole table.
static IMAGE_PATHS: Mutex<Vec<(String, String)>> = Mutex::new(Vec::new());

fn image_path(id: &str) -> Option<String> {
    IMAGE_PATHS.lock().ok()?.iter().rev().find(|(k, _)| k == id).map(|(_, v)| v.clone())
}

fn has_image(id: &str) -> bool {
    IMAGE_PATHS.lock().map(|m| m.iter().any(|(k, _)| k == id)).unwrap_or(false)
}

static IDS: Mutex<Vec<String>> = Mutex::new(Vec::new());
static CLICKS: Mutex<Vec<String>> = Mutex::new(Vec::new());
static COUNT: AtomicU32 = AtomicU32::new(0);
/// The measured width of the count label, in hundredths of a point; 0 when
/// there is none. (An atomic f64 does not exist, and truncating its bits to
/// u32 would keep only the low word — 14.0 has all of those zero.)
static UNREAD_W: AtomicU32 = AtomicU32::new(0);

fn unread_width() -> f64 {
    UNREAD_W.load(Ordering::Relaxed) as f64 / 100.0
}

fn set_unread_width(width: f64) {
    UNREAD_W.store((width * 100.0).round() as u32, Ordering::Relaxed);
}

/// Where the count starts: just right of the glyph.
fn unread_x() -> f64 {
    PAD + ICON + GAP
}

/// Where the first face starts, after the glyph and the count.
fn faces_start() -> f64 {
    PAD + ICON + GAP + (if unread_width() > 0.0 { unread_width() + GAP } else { 0.0 })
}

fn face_x(index: usize) -> f64 {
    faces_start() + index as f64 * PITCH
}

fn width_for(count: usize) -> f64 {
    if count == 0 {
        0.0
    } else {
        faces_start() + DIAMETER + PITCH * (count as f64 - 1.0) + PAD
    }
}

fn index_at(x: f64, count: usize) -> Option<usize> {
    if count == 0 {
        return None;
    }
    let index = ((x - faces_start()) / PITCH).floor();
    if index < 0.0 || index as usize >= count {
        None
    } else {
        Some(index as usize)
    }
}

/// The tray glyph from `assets/tray.svg`: a rounded speech bubble, a tail and
/// three dots, drawn in label colour so it follows the menu bar's appearance.
/// Draws `image` into `rect` cropped centre-cover (the caller clips to the circle).
fn draw_cover(image: &NSImage, rect: NSRect) {
    let size = image.size();
    if size.width <= 0.0 || size.height <= 0.0 {
        image.drawInRect(rect);
        return;
    }
    let scale = (rect.size.width / size.width).max(rect.size.height / size.height);
    let w = size.width * scale;
    let h = size.height * scale;
    image.drawInRect(NSRect::new(
        NSPoint::new(rect.origin.x + (rect.size.width - w) / 2.0, rect.origin.y + (rect.size.height - h) / 2.0),
        NSSize::new(w, h),
    ));
}

/// Loads a cached picture file; `None` where there is no readable image there.
fn load_image(path: &str) -> Option<Retained<NSImage>> {
    NSImage::initWithContentsOfFile(NSImage::alloc(), &NSString::from_str(path))
}

fn draw_icon() {
    let x0 = PAD + 1.0;
    let y0 = (HEIGHT - 18.0) / 2.0;

    let ink = NSColor::labelColor();
    ink.setStroke();
    ink.setFill();

    let body = NSRect::new(
        NSPoint::new(x0 + 1.25, y0 + 4.75),
        NSSize::new(15.5, 10.0),
    );
    let bubble = NSBezierPath::bezierPathWithRoundedRect_xRadius_yRadius(body, 1.75, 1.75);
    bubble.setLineWidth(1.4);
    bubble.stroke();

    let tail = NSBezierPath::bezierPath();
    tail.moveToPoint(NSPoint::new(x0 + 8.6, y0 + 4.75));
    tail.lineToPoint(NSPoint::new(x0 + 5.2, y0 + 2.25));
    tail.lineToPoint(NSPoint::new(x0 + 5.2, y0 + 4.75));
    tail.closePath();
    tail.fill();

    for cx in [5.5, 9.0, 12.5] {
        let dot = NSRect::new(
            NSPoint::new(x0 + cx - 1.0, y0 + 9.75 - 1.0),
            NSSize::new(2.0, 2.0),
        );
        NSBezierPath::bezierPathWithOvalInRect(dot).fill();
    }
}

// --- the hover name ------------------------------------------------------
//
// A face's name, shown at once on hover. AppKit's own tooltip waits the
// system delay (~1.5s) and only re-asks when a rect re-enters, which reads as
// "hover does nothing" across a strip of 20pt faces. This draws its own
// borderless panel under the face instead: `mouseMoved` retargets it in the
// same event, so sweeping across faces shows each name immediately, and
// leaving (or pressing) hides it in the same beat.
//
// One panel, reused; text measured per show because names vary in length.

struct Tooltip {
    panel: Retained<NSPanel>,
    label: Retained<NSTextField>,
    /** What it currently says; re-showing the same name is a no-op. */
    text: String,
}

thread_local! {
    static TOOLTIP: RefCell<Option<Tooltip>> = const { RefCell::new(None) };
}

const TOOLTIP_PAD_X: f64 = 8.0;
const TOOLTIP_PAD_Y: f64 = 3.0;
const TOOLTIP_GAP: f64 = 4.0;

/// Shows `text` centred under `screen_x` (the face's centre), just below the
/// menu bar. No-op when it already says that, so a `mouseMoved` sweep only
/// repositions on a face change.
fn show_tooltip(mtm: MainThreadMarker, text: &str, screen_x: f64, top_y: f64) {
    TOOLTIP.with(|cell| {
        let mut slot = cell.borrow_mut();
        if slot.as_ref().is_some_and(|tip| tip.text == text) && slot.as_ref().is_some_and(|tip| tip.panel.isVisible()) {
            return;
        }
        let tip = match slot.as_mut() {
            Some(tip) => tip,
            None => {
                let panel = NSPanel::initWithContentRect_styleMask_backing_defer(
                    NSPanel::alloc(mtm),
                    NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(10.0, 10.0)),
                    NSWindowStyleMask::Borderless,
                    NSBackingStoreType::Buffered,
                    false,
                );
                panel.setOpaque(false);
                panel.setBackgroundColor(None);
                panel.setHasShadow(true);
                panel.setIgnoresMouseEvents(true);
                panel.setLevel(101);
                unsafe { panel.setReleasedWhenClosed(false) };

                // The system tooltip's look: a dark bubble, light text, both
                // following the appearance through the dynamic colours.
                panel.setBackgroundColor(Some(&NSColor::labelColor()));
                panel.setOpaque(true);

                let label = NSTextField::labelWithString(&NSString::from_str(""), mtm);
                label.setFont(Some(&NSFont::systemFontOfSize(12.0)));
                label.setTextColor(Some(&NSColor::windowBackgroundColor()));
                label.setDrawsBackground(false);
                label.setBezeled(false);
                label.setBordered(false);
                if let Some(view) = panel.contentView() {
                    view.addSubview(&label);
                }

                *slot = Some(Tooltip { panel, label, text: String::new() });
                slot.as_mut().unwrap()
            }
        };

        tip.text.clone_from(&text.to_owned());
        tip.label.setStringValue(&NSString::from_str(text));
        tip.label.sizeToFit();
        let text_size = tip.label.frame().size;
        let width = text_size.width + TOOLTIP_PAD_X * 2.0;
        let height = text_size.height + TOOLTIP_PAD_Y * 2.0;
        tip.label.setFrame(NSRect::new(
            NSPoint::new(TOOLTIP_PAD_X, TOOLTIP_PAD_Y),
            text_size,
        ));
        tip.panel.setFrame_display(
            NSRect::new(
                NSPoint::new(screen_x - width / 2.0, top_y - TOOLTIP_GAP - height),
                NSSize::new(width, height),
            ),
            true,
        );
        tip.panel.orderFrontRegardless();
    });
}

fn hide_tooltip() {
    TOOLTIP.with(|cell| {
        if let Some(tip) = cell.borrow_mut().as_mut() {
            tip.panel.orderOut(None::<&AnyObject>);
        }
    });
}

// --- the strip view ----------------------------------------------------------

struct StripIvars {
    faces: RefCell<Vec<Face>>,
    /** One label per face, kept so the initials sit on the circles. */
    labels: RefCell<Vec<Retained<NSTextField>>>,
    /** The unread count, kept apart: it changes without touching the faces. */
    count: RefCell<Option<Retained<NSTextField>>>,
    /** (index, dx) while a face shakes; TS runs the frames. */
    shake: Cell<Option<(usize, f64)>>,
    /** Decoded pictures by conversation id, built on the main thread only. */
    images: RefCell<HashMap<String, Retained<NSImage>>>,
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

            draw_icon();

            for (index, face) in faces.iter().enumerate() {
                let dx = match shake {
                    Some((i, offset)) if i == index => offset,
                    _ => 0.0,
                };
                let rect = NSRect::new(
                    NSPoint::new(face_x(index) + dx, (HEIGHT - DIAMETER) / 2.0),
                    NSSize::new(DIAMETER, DIAMETER),
                );

                // The panel's own avatar colours, handed in by the TS side.
                NSColor::colorWithSRGBRed_green_blue_alpha(face.bg.0, face.bg.1, face.bg.2, 1.0).setFill();
                NSBezierPath::bezierPathWithOvalInRect(rect).fill();

                // The contact's picture, when TS has cached one by now: drawn
                // into the circle (cover-cropped) over the tint, under the ring.
                // The initials label sits above this in the view hierarchy, so
                // hide it by position — the picture is opaque where it lands.
                let image = {
                    let cached = self.ivars().images.borrow().get(&face.id).cloned();
                    match cached {
                        Some(image) => Some(image),
                        None => {
                            let loaded = image_path(&face.id).as_deref().and_then(load_image);
                            if let Some(image) = &loaded {
                                self.ivars().images.borrow_mut().insert(face.id.clone(), image.clone());
                            }
                            loaded
                        }
                    }
                };
                if let Some(image) = image {
                    let clip = NSBezierPath::bezierPathWithOvalInRect(rect);
                    clip.addClip();
                    draw_cover(&image, rect);
                }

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

        #[unsafe(method(mouseEntered:))]
        fn mouse_entered(&self, event: &NSEvent) {
            self.hover(event);
        }

        #[unsafe(method(mouseMoved:))]
        fn mouse_moved(&self, event: &NSEvent) {
            self.hover(event);
        }

        #[unsafe(method(mouseExited:))]
        fn mouse_exited(&self, _event: &NSEvent) {
            hide_tooltip();
        }

        #[unsafe(method(mouseDown:))]
        fn mouse_down(&self, event: &NSEvent) {
            // Primary presses are the button's to answer (`clicked:` below);
            // handling them here as well queued a second, differently-resolved
            // click per press. Only the secondary press comes through here.
            if event.r#type() != NSEventType::RightMouseDown {
                return;
            }
            let point = self.convertPoint_fromView(event.locationInWindow(), None);
            self.handle_click(point, true);
        }

        /// The status button's action — the primary press. Resolved from the
        /// current event's own location (the same conversion `mouseDown:`
        /// used), not the global mouse location, which landed a face late.
        #[unsafe(method(clicked:))]
        fn clicked(&self, _sender: Option<&AnyObject>) {
            let Some(mtm) = MainThreadMarker::new() else { return };
            let Some(event) = NSApplication::sharedApplication(mtm).currentEvent() else { return };
            if event.r#type() == NSEventType::RightMouseDown {
                return;
            }
            let point = self.convertPoint_fromView(event.locationInWindow(), None);
            self.handle_click(point, false);
        }

        #[unsafe(method(view:stringForToolTip:point:userData:))]
        fn tooltip(
            &self,
            _view: &NSView,
            _tag: NSToolTipTag,
            point: NSPoint,
            data: *mut c_void,
        ) -> *mut NSString {
            // One rect covers the strip, so the face comes from where the
            // pointer is: the rects stay right when the count widens.
            let _ = data;
            let faces = self.ivars().faces.borrow();
            let index = ((point.x - faces_start()) / PITCH).floor();
            let name = if index >= 0.0 && (index as usize) < faces.len() {
                faces[index as usize].name.clone()
            } else {
                String::new()
            };
            Retained::autorelease_return(NSString::from_str(&name))
        }
    }
);

impl StripView {
    /// The name under the pointer, shown at once (see `show_tooltip`).
    /// Outside the faces (over the glyph or the count) there is none.
    fn hover(&self, event: &NSEvent) {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let point = self.convertPoint_fromView(event.locationInWindow(), None);
        let index = ((point.x - faces_start()) / PITCH).floor() as i64;
        let faces = self.ivars().faces.borrow();
        if index < 0 || index as usize >= faces.len() {
            drop(faces);
            hide_tooltip();
            return;
        }
        let face = &faces[index as usize];
        let (base_x, base_y, _h) = self.origin();
        let center_x = base_x + face_x(index as usize) + DIAMETER / 2.0;
        let name = face.name.clone();
        show_tooltip(mtm, &name, center_x, base_y);
    }

    /// A press at `point` (view coordinates): the glyph toggles the panel,
    /// a face opens its conversation, a secondary press pops the app menu.
    /// Both `mouseDown:` and the button's `clicked:` land here.
    fn handle_click(&self, point: NSPoint, right: bool) {
        hide_tooltip();
        let count = self.ivars().faces.borrow().len();
        let (base_x, base_y, h) = self.origin();

        let push = |id: &str, x: f64, w: f64| {
            if let Ok(mut queue) = CLICKS.lock() {
                queue.push(format!(
                    r#"{{"id":{},"x":{x:.1},"y":{base_y:.1},"w":{w:.1},"h":{h:.1}}}"#,
                    json_string(id)
                ));
            }
        };

        // Secondary press: TS pops the app menu under the strip.
        if right {
            push("menu", base_x, 0.0);
            return;
        }

        // The glyph on the left opens the panel without picking a channel.
        if point.x < faces_start() {
            push("tray", base_x, faces_start());
            return;
        }

        let Some(index) = index_at(point.x, count) else {
            return;
        };
        let Some(id) = IDS.lock().ok().and_then(|ids| ids.get(index).cloned()) else {
            return;
        };

        push(&id, base_x + face_x(index), DIAMETER);
    }

    /// The strip in NSH's bounds: x of its left edge, y of its bottom, height.
    fn origin(&self) -> (f64, f64, f64) {
        let (Some(window), Some(mtm)) = (self.window(), MainThreadMarker::new()) else {
            return (0.0, 0.0, HEIGHT);
        };
        let frame = window.frame();
        let screen_h = NSScreen::screens(mtm)
            .iter()
            .next()
            .map(|screen| screen.frame().size.height)
            .unwrap_or(0.0);
        // AppKit is bottom-left; NSH's bounds are top-left, y down.
        (
            frame.origin.x,
            screen_h - (frame.origin.y + frame.size.height),
            frame.size.height,
        )
    }

    fn new(mtm: MainThreadMarker, frame: NSRect) -> Retained<Self> {
        let this = Self::alloc(mtm).set_ivars(StripIvars {
            faces: RefCell::new(Vec::new()),
            labels: RefCell::new(Vec::new()),
            count: RefCell::new(None),
            shake: Cell::new(None),
            images: RefCell::new(HashMap::new()),
        });
        unsafe { msg_send![super(this), initWithFrame: frame] }
    }

    fn render(&self, mtm: MainThreadMarker, faces: Vec<Face>) {
        let count = faces.len();

        // Labels: one per face, centred on its circle.
        for label in self.ivars().labels.borrow_mut().drain(..) {
            label.removeFromSuperview();
        }

        let mut labels = Vec::with_capacity(count);
        for face in faces.iter() {
            let label = NSTextField::labelWithString(&NSString::from_str(&face.initial), mtm);
            // A face that already has a picture needs no initials over it: it
            // is hidden here and stays in the vec so relayout keeps its place.
            let has_picture = has_image(&face.id);
            if has_picture {
                label.setHidden(true);
            }
            label.setFont(Some(&NSFont::boldSystemFontOfSize(9.0)));
            label.setTextColor(Some(&NSColor::colorWithSRGBRed_green_blue_alpha(
                face.fg.0, face.fg.1, face.fg.2, 1.0,
            )));
            label.setAlignment(NSTextAlignment::Center);
            // Measure the text, then centre that box in the circle: a 20pt-tall
            // text field puts the glyphs off-centre.
            label.sizeToFit();
            self.addSubview(&label);
            labels.push(label);
        }

        *self.ivars().labels.borrow_mut() = labels;
        *self.ivars().faces.borrow_mut() = faces;
        self.relayout();
    }

    /// Hides one face's initials now that its picture has landed.
    fn hide_label(&self, id: &str) {
        if let Some(index) = self.ivars().faces.borrow().iter().position(|f| f.id == id)
            && let Some(label) = self.ivars().labels.borrow().get(index)
        {
            label.setHidden(true);
        }
        self.setNeedsDisplay(true);
    }

    /// The count label: created, re-worded or removed, then everything reflows.
    /// Only the number moves — the glyph and the faces stay where they are.
    fn set_count(&self, mtm: MainThreadMarker, unread: u32) {
        let mut slot = self.ivars().count.borrow_mut();

        if unread == 0 || self.ivars().faces.borrow().is_empty() {
            if let Some(label) = slot.take() {
                label.removeFromSuperview();
            }
            set_unread_width(0.0);
        } else {
            let text = NSString::from_str(&unread.to_string());
            let label = match slot.as_ref() {
                Some(label) => {
                    label.setStringValue(&text);
                    label.clone()
                }
                None => {
                    let label = NSTextField::labelWithString(&text, mtm);
                    label.setFont(Some(&NSFont::boldSystemFontOfSize(10.0)));
                    label.setTextColor(Some(&NSColor::labelColor()));
                    label.setAlignment(NSTextAlignment::Left);
                    self.addSubview(&label);
                    *slot = Some(label.clone());
                    label
                }
            };
            label.sizeToFit();
            let width = label.frame().size.width;
            set_unread_width(width);
        }

        drop(slot);
        self.relayout();
    }

    /// Sizes the strip and puts every label where the current layout says.
    fn relayout(&self) {
        let count = self.ivars().faces.borrow().len();
        self.setFrame(NSRect::new(
            NSPoint::new(0.0, 0.0),
            NSSize::new(width_for(count), HEIGHT),
        ));

        for (index, label) in self.ivars().labels.borrow().iter().enumerate() {
            let size = label.frame().size;
            label.setFrame(NSRect::new(
                NSPoint::new(
                    face_x(index) + (DIAMETER - size.width) / 2.0,
                    (HEIGHT - size.height) / 2.0,
                ),
                size,
            ));
        }

        if let Some(label) = self.ivars().count.borrow().as_ref() {
            let size = label.frame().size;
            label.setFrame(NSRect::new(
                NSPoint::new(unread_x(), (HEIGHT - size.height) / 2.0),
                size,
            ));
        }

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
    let (faces, unread) = parse(&spec);

    if let Ok(mut ids) = IDS.lock() {
        *ids = faces.iter().map(|f| f.id.clone()).collect();
    }

    let signature: String = faces.iter().map(Face::signature).collect::<Vec<_>>().join("\n");

    DispatchQueue::main().exec_async(move || {
        if let Some(mtm) = MainThreadMarker::new() {
            apply(mtm, faces, unread, signature);
        }
    });

    true
}

fn apply(mtm: MainThreadMarker, faces: Vec<Face>, unread: u32, signature: String) {
    STRIP.with(|cell| {
        let mut slot = cell.borrow_mut();

        // Same faces, another count: re-word the label and widen the item in
        // place. Removing and re-adding the status item is what animated the
        // whole strip every time a message arrived.
        if let Some(strip) = slot.as_mut().filter(|strip| strip.signature == signature) {
            strip.view.set_count(mtm, unread);
            let width = strip.view.frame().size.width;
            strip.item.setLength(width);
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

        // One tooltip rect over the whole strip: the face is found from the
        // point when asked, so the rects never go stale when the count widens.
        unsafe {
            view.addToolTipRect_owner_userData(
                NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(width, HEIGHT)),
                &*view as &AnyObject,
                std::ptr::null_mut(),
            );
        }

        let area = unsafe {
            NSTrackingArea::initWithRect_options_owner_userInfo(
                NSTrackingArea::alloc(),
                view.bounds(),
                NSTrackingAreaOptions::MouseEnteredAndExited
                    | NSTrackingAreaOptions::MouseMoved
                    | NSTrackingAreaOptions::ActiveAlways
                    | NSTrackingAreaOptions::InVisibleRect,
                Some(&*view as &AnyObject),
                None,
            )
        };
        view.addTrackingArea(&area);

        button.setImage(None);
        button.setTitle(&NSString::from_str(""));
        // The button eats presses itself, so the strip's own `mouseDown:`
        // rarely fires; route the button's action to the strip, which
        // resolves the face under the cursor (see `clicked:`).
        unsafe {
            button.setTarget(Some(&*view as &AnyObject));
            button.setAction(Some(objc2::sel!(clicked:)));
        }
        button.addSubview(&view);
        view.render(mtm, faces.clone());
        view.set_count(mtm, unread);
        let width = view.frame().size.width;
        item.setLength(width);

        COUNT.store(faces.len() as u32, Ordering::Relaxed);
        *slot = Some(Strip { item, view, faces, signature });
    });
}

/// TS-side picture landing: `path` is the cached file for conversation `id`.
/// Stored now, decoded on the main thread at the next draw.
pub fn set_image(id: String, path: String) -> bool {
    if let Ok(mut map) = IMAGE_PATHS.lock() {
        map.retain(|(k, _)| *k != id);
        map.push((id.clone(), path));
    }
    DispatchQueue::main().exec_async(move || {
        STRIP.with(|cell| {
            if let Some(strip) = cell.borrow().as_ref() {
                strip.view.hide_label(&id);
            }
        });
    });
    true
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

/// `unread=N` on its own line, then one `id|hue|initial|name|bghex|fghex` per face.
fn parse(spec: &str) -> (Vec<Face>, u32) {
    let mut unread = 0u32;
    let mut faces = Vec::new();

    for line in spec.lines().filter(|line| !line.trim().is_empty()) {
        if let Some(value) = line.trim().strip_prefix("unread=") {
            unread = value.trim().parse::<u32>().unwrap_or(0);
            continue;
        }

        let mut parts = line.split('|');
        let Some(id) = parts.next().map(|v| v.trim().to_owned()) else {
            continue;
        };
        if id.is_empty() {
            continue;
        }
        let hue = parts.next().and_then(|v| v.trim().parse::<f64>().ok()).unwrap_or(200.0);
        let initial = parts.next().unwrap_or("").trim().chars().take(2).collect::<String>();
        let name = parts.next().unwrap_or("").trim().to_owned();
        let bg = parts.next().map(hex_rgb).unwrap_or((0.9, 0.9, 0.9));
        let fg = parts.next().map(hex_rgb).unwrap_or((0.25, 0.25, 0.25));
        faces.push(Face { id, hue, initial, name, bg, fg });
    }

    (faces, unread)
}

fn hex_rgb(value: &str) -> (f64, f64, f64) {
    let hex = value.trim().trim_start_matches('#');
    if hex.len() < 6 {
        return (0.9, 0.9, 0.9);
    }
    let channel = |i: usize| u8::from_str_radix(&hex[i..i + 2], 16).unwrap_or(230) as f64 / 255.0;
    (channel(0), channel(2), channel(4))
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

#[cfg(test)]
mod tests {
    use super::*;

    /// The count is measured, not guessed, and the faces clear it. One test, in
    /// order: the width lives in a static the two cases share, and cargo runs
    /// tests on their own threads.
    #[test]
    fn a_wider_count_pushes_the_faces_right_and_widens_the_item() {
        set_unread_width(0.0);
        let (_narrow_item, narrow_faces) = (width_for(3), faces_start());
        assert_eq!(narrow_faces, PAD + ICON + GAP);

        set_unread_width(8.0);
        let (one_digit_item, one_digit_faces) = (width_for(3), faces_start());
        assert_eq!(one_digit_faces, narrow_faces + 8.0 + GAP);

        set_unread_width(20.0);
        let (three_digit_item, three_digit_faces) = (width_for(3), faces_start());
        assert!(three_digit_faces > one_digit_faces);
        assert!((three_digit_item - one_digit_item - 12.0).abs() < 0.01);

        set_unread_width(14.0);
        assert_eq!(unread_x(), PAD + ICON + GAP);
        assert_eq!(faces_start(), PAD + ICON + GAP + 14.0 + GAP);
        assert_eq!(width_for(3), faces_start() + DIAMETER + PITCH * 2.0 + PAD);
    }
}
