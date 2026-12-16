//! Non-macOS stand-in: the menu bar is a macOS idea, and the web build still
//! has to compile and load the module.

pub fn set(_spec: String) -> bool {
    false
}

pub fn poll() -> String {
    String::new()
}

pub fn count() -> u32 {
    0
}

pub fn shake(_id: String, _offset: f64) -> bool {
    false
}

pub fn set_image(_id: String, _path: String) -> bool {
    false
}

pub fn clear() {}
