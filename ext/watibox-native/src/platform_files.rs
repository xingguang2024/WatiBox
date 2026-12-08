//! macOS: handing a path or a URL to the system (`NSWorkspace`).

use objc2::runtime::{AnyClass, AnyObject};
use objc2::{msg_send, MainThreadMarker};
use objc2_foundation::{NSString, NSURL};

fn workspace() -> *mut AnyObject {
    if MainThreadMarker::new().is_none() {
        return std::ptr::null_mut();
    }
    unsafe {
        let Some(class) = AnyClass::get(c"NSWorkspace") else {
            return std::ptr::null_mut();
        };
        msg_send![class, sharedWorkspace]
    }
}

/// Opens `path` with its default app: a PDF in Preview, a picture in Preview,
/// a voice note in Music — whatever the system has for it.
pub fn open(path: String) -> bool {
    if path.is_empty() {
        return false;
    }
    let workspace = workspace();
    if workspace.is_null() {
        return false;
    }
    let url = NSURL::fileURLWithPath(&NSString::from_str(&path));
    unsafe {
        let opened: bool = msg_send![workspace, openURL: &*url];
        opened
    }
}

/// Opens a URL outside the app: a template's link, a `tel:`, a `mailto:`, a
/// WhatsApp Flow. False for anything that is not an absolute URL the system
/// should hand to another app.
pub fn external(url: String) -> bool {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return false;
    }
    let lowered = trimmed.to_ascii_lowercase();
    if lowered.starts_with("javascript:") || lowered.starts_with("data:") {
        return false;
    }
    if !lowered.contains("://") && !lowered.starts_with("mailto:") && !lowered.starts_with("tel:") {
        return false;
    }

    let workspace = workspace();
    if workspace.is_null() {
        return false;
    }
    let Some(target) = NSURL::URLWithString(&NSString::from_str(trimmed)) else {
        return false;
    };
    unsafe {
        let opened: bool = msg_send![workspace, openURL: &*target];
        opened
    }
}

/// Shows `path` in a Finder window, selected.
pub fn reveal(path: String) -> bool {
    if path.is_empty() {
        return false;
    }
    let workspace = workspace();
    if workspace.is_null() {
        return false;
    }
    let file = NSString::from_str(&path);
    let empty = NSString::from_str("");
    unsafe {
        let shown: bool =
            msg_send![workspace, selectFile: &*file, inFileViewerRootedAtPath: &*empty];
        shown
    }
}
