//! Voice notes: record with `AVAudioRecorder` (the objs are unbound here, so
//! it goes through `msg_send!`) and hand the bytes back as base64.
//!
//! A packaged app needs `NSMicrophoneUsageDescription`; in a bare development
//! host the system refuses the microphone, so `start()` returns false and the
//! panel says so instead of failing silently.

use std::cell::RefCell;

use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, ProtocolObject};
use objc2::{msg_send, MainThreadMarker};
use objc2_foundation::{NSMutableDictionary, NSNumber, NSString, NSURL, NSTemporaryDirectory};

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
    if MainThreadMarker::new().is_none() {
        return false;
    }
    discard();

    let path = format!(
        "{}/wati-voice-{}.m4a",
        NSTemporaryDirectory().to_string(),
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
