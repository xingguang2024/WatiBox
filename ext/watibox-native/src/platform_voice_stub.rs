//! Non-macOS stand-in: no recorder, the panel says so.

pub fn status() -> String {
    "unsupported".to_owned()
}

pub fn request() -> bool {
    false
}

pub fn start() -> bool {
    false
}

pub fn stop() -> String {
    String::new()
}

pub fn cancel() {}
