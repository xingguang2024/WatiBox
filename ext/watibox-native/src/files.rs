//! The chat's files: reading what a drag hands over, and the media cache the
//! panel plays, previews and opens.
//!
//! Bytes come from two places — a dropped `file:` URL, or base64 out of the
//! Wati API — and neither can be handed to `Image`/`AudioPlayer`/Preview
//! directly: they all take a path. `save` puts the bytes somewhere stable and
//! says where; `open` and `reveal` then hand that path to the system.

use std::path::PathBuf;

use crate::platform_files;
use crate::util::{base64, file_path, json_string, unbase64};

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

/// `~/Library/Caches/com.watibox.app/media` — written bytes outlive a reopen,
/// so the same picture or voice note is fetched once.
fn cache_dir() -> Option<PathBuf> {
    let home = std::env::var("HOME").ok()?;
    if home.is_empty() {
        return None;
    }
    Some(PathBuf::from(home).join("Library/Caches/com.watibox.app/media"))
}

/// Keeps the `/`, quotes and spaces of a Wati file name out of a path.
fn safe_name(name: &str) -> String {
    let base = name.rsplit('/').next().unwrap_or("file");
    let cleaned: String = base
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '\0' => '_',
            c if c.is_control() => '_',
            c => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_start_matches('.');
    if trimmed.is_empty() {
        "file".to_owned()
    } else {
        trimmed.to_owned()
    }
}

/// Writes `data` (base64) as `name` in the media cache; its path, or `""`.
pub fn save(name: String, data: String) -> String {
    let bytes = unbase64(&data);
    if bytes.is_empty() {
        return String::new();
    }
    let Some(dir) = cache_dir() else {
        return String::new();
    };
    if std::fs::create_dir_all(&dir).is_err() {
        return String::new();
    }

    let file = dir.join(safe_name(&name));
    if std::fs::write(&file, &bytes).is_err() {
        return String::new();
    }
    file.to_string_lossy().into_owned()
}

/// The cached copy of `name`, when it is already on disk.
pub fn cached(name: String) -> String {
    let Some(dir) = cache_dir() else {
        return String::new();
    };
    let file = dir.join(safe_name(&name));
    if file.is_file() {
        file.to_string_lossy().into_owned()
    } else {
        String::new()
    }
}

/// Opens `path` with its default app; the platform decides how.
pub fn open(path: String) -> bool {
    platform_files::open(path)
}

/// Shows `path` in the file manager.
pub fn reveal(path: String) -> bool {
    platform_files::reveal(path)
}

/// Opens a URL outside the app.
pub fn external(url: String) -> bool {
    platform_files::external(url)
}
