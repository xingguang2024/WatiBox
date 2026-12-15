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

/// A dropped file larger than this is refused before it is read: the whole
/// file goes through memory as bytes and then again as base64.
const MAX_DROP_BYTES: u64 = 64 * 1024 * 1024;
/// The media cache is trimmed to this when it grows past it. Files are evicted
/// oldest-first by modification time, which is when they were last written.
const CACHE_BUDGET_BYTES: u64 = 500 * 1024 * 1024;

/// `{"error":"too_big","size":n}` when the drop is over the limit, so the
/// panel can say so instead of "unreadable".
fn too_big(size: u64) -> String {
    format!(r#"{{"error":"too_big","size":{size}}}"#)
}

/// `{"data":"<base64>","size":n,"name":"a.pdf"}`, or `""` when unreadable.
pub fn read(uri: String) -> String {
    let path = file_path(&uri);
    let Ok(meta) = std::fs::metadata(&path) else {
        return String::new();
    };
    if meta.len() > MAX_DROP_BYTES {
        return too_big(meta.len());
    }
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
///
/// The cache is trimmed after every write that crossed the budget: a chat
/// client that never forgets a picture grows without bound on a busy tenant.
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
    trim_cache(&dir, &file);
    file.to_string_lossy().into_owned()
}

/// Evicts the least recently written files until the directory fits the budget.
/// `keep` is the file just written and is never a candidate.
fn trim_cache(dir: &std::path::Path, keep: &std::path::Path) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let keep_len = keep.metadata().map(|m| m.len()).unwrap_or(0);
    let mut files: Vec<(std::time::SystemTime, u64, PathBuf)> = Vec::new();
    let mut total: u64 = keep_len;
    for entry in entries.flatten() {
        let path = entry.path();
        if path == keep || !path.is_file() {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let written = meta.modified().unwrap_or(std::time::UNIX_EPOCH);
        total += meta.len();
        files.push((written, meta.len(), path));
    }
    if total <= CACHE_BUDGET_BYTES {
        return;
    }

    // Oldest first, until what is left fits.
    files.sort_by_key(|(written, _, _)| *written);
    for (_, size, path) in files {
        if total <= CACHE_BUDGET_BYTES {
            break;
        }
        if std::fs::remove_file(&path).is_ok() {
            total = total.saturating_sub(size);
        }
    }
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
