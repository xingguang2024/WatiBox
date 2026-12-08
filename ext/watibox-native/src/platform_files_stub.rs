//! Non-macOS stand-in: a path or a URL goes nowhere.

pub fn open(path: String) -> bool {
    let _ = path;
    false
}

pub fn reveal(path: String) -> bool {
    let _ = path;
    false
}

pub fn external(url: String) -> bool {
    let _ = url;
    false
}
