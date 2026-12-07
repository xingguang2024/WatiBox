//! Reads the system clipboard: a long JSON pasted into a text field is a case
//! the field itself may swallow, so the app can pull it directly.

use objc2_app_kit::{NSPasteboard, NSPasteboardTypeString};
use objc2_foundation::MainThreadMarker;

/// The clipboard's plain text, or an empty string.
pub fn text() -> String {
    // AppKit wants the main thread; off it the clipboard is simply unreadable.
    if MainThreadMarker::new().is_none() {
        return String::new();
    }

    let pasteboard = NSPasteboard::generalPasteboard();
    pasteboard
        .stringForType(unsafe { NSPasteboardTypeString })
        .map(|value| value.to_string())
        .unwrap_or_default()
}
