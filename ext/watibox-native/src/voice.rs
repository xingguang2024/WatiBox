//! Voice notes: record with `AVAudioRecorder` (the objs are unbound here, so
//! it goes through `msg_send!`) and hand the bytes back as base64.
//!
//! `AVFoundation`/`AVFAudio` are loaded by hand: the packaged runner links
//! neither, and a class the process never loaded cannot be looked up — the old
//! `AnyClass::get("AVAudioRecorder")` only succeeded while WebKit happened to
//! pull AVFAudio in.
//!
//! Recording itself needs the privacy grant. The bundle's
//! `NSMicrophoneUsageDescription` (`nsh.json` `macos.infoPlist`) is what makes
//! macOS willing to ask; `status()`/`request()` drive that prompt, so the panel
//! can say "allow it" instead of "cannot record". A bare development host has
//! no such key: there the prompt never appears and `start()` stays false.

use std::cell::RefCell;
use std::ffi::c_void;
use std::sync::Once;

use block2::RcBlock;
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, Bool, ProtocolObject};
use objc2::msg_send;
use objc2_foundation::{NSMutableDictionary, NSNumber, NSString, NSURL, NSTemporaryDirectory};

/// `AVMediaTypeAudio`.
const MEDIA_TYPE_AUDIO: &str = "soun";

/// `AVAuthorizationStatus`, as the ObjC method returns it.
const NOT_DETERMINED: i64 = 0;
const RESTRICTED: i64 = 1;
const DENIED: i64 = 2;
const AUTHORIZED: i64 = 3;

const RTLD_LAZY: i32 = 0x1;
const RTLD_GLOBAL: i32 = 0x8;

unsafe extern "C" {
    fn dlopen(filename: *const std::os::raw::c_char, flag: i32) -> *mut c_void;
}

/// Loads the two frameworks `AVAudioRecorder` and `AVCaptureDevice` live in.
fn ensure_frameworks() {
    static ONCE: Once = Once::new();
    ONCE.call_once(|| unsafe {
        for path in [
            c"/System/Library/Frameworks/AVFoundation.framework/AVFoundation",
            c"/System/Library/Frameworks/AVFAudio.framework/AVFAudio",
        ] {
            dlopen(path.as_ptr(), RTLD_LAZY | RTLD_GLOBAL);
        }
    });
}

/// Whether this bundle declares a microphone usage description at all. Without
/// it macOS refuses the request — and asking anyway is what kills a bare
/// development host instead of answering it.
fn declares_usage() -> bool {
    unsafe {
        let Some(bundle_class) = AnyClass::get(c"NSBundle") else {
            return false;
        };
        let bundle: *mut AnyObject = msg_send![bundle_class, mainBundle];
        if bundle.is_null() {
            return false;
        }
        let info: *mut AnyObject = msg_send![bundle, infoDictionary];
        if info.is_null() {
            return false;
        }
        let key = NSString::from_str("NSMicrophoneUsageDescription");
        let value: *mut AnyObject = msg_send![info, objectForKey: &*key];
        !value.is_null()
    }
}

/// `authorized` | `undetermined` | `denied` | `restricted` | `unsupported`.
pub fn status() -> String {
    ensure_frameworks();

    if !declares_usage() {
        return "unsupported".to_owned();
    }

    let raw: i64 = unsafe {
        let Some(class) = AnyClass::get(c"AVCaptureDevice") else {
            return "unsupported".to_owned();
        };
        let media = NSString::from_str(MEDIA_TYPE_AUDIO);
        msg_send![class, authorizationStatusForMediaType: &*media]
    };

    match raw {
        AUTHORIZED => "authorized",
        NOT_DETERMINED => "undetermined",
        DENIED => "denied",
        RESTRICTED => "restricted",
        _ => "unsupported",
    }
    .to_owned()
}

/// Raises the system prompt; the answer arrives in [`status`], not here.
pub fn request() -> bool {
    ensure_frameworks();

    if !declares_usage() {
        return false;
    }

    unsafe {
        let Some(class) = AnyClass::get(c"AVCaptureDevice") else {
            return false;
        };
        let media = NSString::from_str(MEDIA_TYPE_AUDIO);
        let handler = RcBlock::new(|_granted: Bool| {});
        let _: () = msg_send![
            class,
            requestAccessForMediaType: &*media,
            completionHandler: &*handler
        ];
    }

    true
}

use crate::util::base64;

struct Active {
    recorder: Retained<AnyObject>,
    path: String,
}

thread_local! {
    static ACTIVE: RefCell<Option<Active>> = const { RefCell::new(None) };
}

const AUDIO_QUALITY_HIGH: i32 = 96;
const FORMAT_MPEG4_AAC: i32 = 1_633_772_320;

pub fn start() -> bool {
    ensure_frameworks();

    // The JS runs on nsh's own thread, not the main thread (the JS thread is
    // where nshm methods are called from). AVAudioRecorder does not need the
    // main thread; guarding on `MainThreadMarker` here only refused every
    // recording from the panel.

    // Never hand TCC a request it can only refuse: `undetermined` needs
    // `request()` first, and `denied` needs System Settings.
    match status().as_str() {
        "authorized" | "unsupported" => {}
        _ => return false,
    }
    discard();

    let path = format!(
        "{}/wati-voice-{}.m4a",
        NSTemporaryDirectory(),
        millis()
    );

    unsafe {
        let Some(class) = AnyClass::get(c"AVAudioRecorder") else {
            return false;
        };

        let url = NSURL::fileURLWithPath(&NSString::from_str(&path));
        let settings: Retained<NSMutableDictionary<NSString, NSNumber>> = NSMutableDictionary::new();
        let put = |name: &str, value: Retained<NSNumber>| {
            let key = NSString::from_str(name);
            settings.setObject_forKey(&value, ProtocolObject::from_ref(&*key));
        };
        put("AVFormatIDKey", NSNumber::numberWithInt(FORMAT_MPEG4_AAC));
        put("AVSampleRateKey", NSNumber::numberWithDouble(44_100.0));
        put("AVNumberOfChannelsKey", NSNumber::numberWithInt(1));
        put("AVEncoderAudioQualityKey", NSNumber::numberWithInt(AUDIO_QUALITY_HIGH));

        let allocated: *mut AnyObject = msg_send![class, alloc];
        let recorder: *mut AnyObject = msg_send![
            allocated,
            initWithURL: &*url,
            settings: &*settings,
            error: std::ptr::null_mut::<*mut AnyObject>()
        ];
        let Some(recorder) = Retained::retain(recorder) else {
            return false;
        };

        let started: bool = msg_send![&*recorder, record];
        if !started {
            return false;
        }

        ACTIVE.with(|cell| {
            *cell.borrow_mut() = Some(Active { recorder, path });
        });
    }

    true
}

/// Stops and returns `{"data":"<base64>","size":n,"seconds":s}`, or `""`.
pub fn stop() -> String {
    let Some(active) = ACTIVE.with(|cell| cell.borrow_mut().take()) else {
        return String::new();
    };

    let seconds: f64 = unsafe { msg_send![&*active.recorder, currentTime] };
    unsafe {
        let _: () = msg_send![&*active.recorder, stop];
    }

    let bytes = std::fs::read(&active.path).unwrap_or_default();
    let _ = std::fs::remove_file(&active.path);
    if bytes.is_empty() {
        return String::new();
    }

    format!(
        r#"{{"data":"{}","size":{},"seconds":{:.1}}}"#,
        base64(&bytes),
        bytes.len(),
        seconds
    )
}

pub fn cancel() {
    discard();
}

fn discard() {
    if let Some(active) = ACTIVE.with(|cell| cell.borrow_mut().take()) {
        unsafe {
            let _: () = msg_send![&*active.recorder, stop];
        }
        let _ = std::fs::remove_file(&active.path);
    }
}

fn millis() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}
