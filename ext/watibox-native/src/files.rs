//! Reads a dropped file for the chat: the drag gives `file:` URLs, not bytes.

use crate::util::{base64, file_path, json_string};

/// `{"data":"<base64>","size":n,"name":"a.pdf"}`, or `""` when unreadable.
pub fn read(uri: String) -> String {
    let path = file_path(&uri);
    let Ok(bytes) = std::fs::read(&path) else {
        return String::new();
    };
    if bytes.is_empty() {
        return String::new();
    }
    let name = path.rsplit('/').next().unwrap_or("file").to_owned();
    format!(
        r#"{{"data":"{}","size":{},"name":{}}}"#,
        base64(&bytes),
        bytes.len(),
        json_string(&name)
    )
}
