//! Small helpers shared by the modules that hand bytes to TS.

use base64::Engine;
use std::borrow::Cow;

/// Standard base64 with padding, which is what `Buffer.toString("base64")` on
/// the TS side produces and expects.
const B64: base64::engine::GeneralPurpose = base64::engine::general_purpose::STANDARD;

pub fn base64(bytes: &[u8]) -> String {
    B64.encode(bytes)
}

/// A JSON string literal. `serde_json` escapes what JSON needs escaped — the
/// control characters the hand-written version let through would have made the
/// whole payload unparseable.
pub fn json_string(value: &str) -> String {
    serde_json::to_string(value).unwrap_or_else(|_| "\"\"".to_owned())
}

/// The bytes a base64 string carries; empty where it is malformed. ASCII
/// whitespace anywhere is ignored (a MIME-style line break is not corruption),
/// and padding is required, as `Buffer.toString("base64")` writes it.
pub fn unbase64(text: &str) -> Vec<u8> {
    let clean: Vec<u8> = text
        .bytes()
        .filter(|byte| !byte.is_ascii_whitespace())
        .collect();
    B64.decode(&clean).unwrap_or_default()
}

/// `file:///Users/a%20b/%E4%B8%AD%E6%96%87.pdf` → `/Users/a b/中文.pdf`.
///
/// Percent-decoding works on bytes and the result is validated as UTF-8: a
/// multi-byte sequence that was split across `%XX` triples (every non-ASCII
/// path) only reads correctly that way.
pub fn file_path(uri: &str) -> String {
    let path = uri.strip_prefix("file://").unwrap_or(uri);
    let bytes = path.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = &path[i + 1..i + 3];
            if let Ok(value) = u8::from_str_radix(hex, 16) {
                out.push(value);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    match String::from_utf8(out) {
        Ok(text) => text,
        // Not valid UTF-8 (a lone surrogate, a broken escape): keep what was given.
        Err(_) => Cow::Borrowed(path).into_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_round_trips_with_padding() {
        assert_eq!(base64(b"hello"), "aGVsbG8=");
        assert_eq!(base64(b""), "");
        assert_eq!(unbase64("aGVsbG8="), b"hello");
        assert_eq!(unbase64("aGVs\r\nbG8="), b"hello");
        assert!(unbase64("not base64!!").is_empty());
    }

    #[test]
    fn json_string_escapes_controls() {
        assert_eq!(json_string("a\"b"), "\"a\\\"b\"");
        assert_eq!(json_string("a\nb"), "\"a\\nb\"");
        assert_eq!(json_string("a\u{1}b"), "\"a\\u0001b\"");
    }

    #[test]
    fn file_path_decodes_ascii_and_utf8() {
        assert_eq!(file_path("file:///Users/a%20b.pdf"), "/Users/a b.pdf");
        // 中文 as three-byte UTF-8, each byte escaped.
        assert_eq!(file_path("file:///tmp/%E4%B8%AD%E6%96%87.pdf"), "/tmp/中文.pdf");
        assert_eq!(file_path("file:///tmp/%zz.pdf"), "/tmp/%zz.pdf");
        assert_eq!(file_path("/plain/path"), "/plain/path");
    }
}
