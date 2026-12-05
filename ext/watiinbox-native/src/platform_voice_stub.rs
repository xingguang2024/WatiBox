//! Non-macOS stand-in: no recorder, the panel says so.

pub fn start() -> bool {
    false
}

pub fn stop() -> String {
    String::new()
}

pub fn cancel() {}
