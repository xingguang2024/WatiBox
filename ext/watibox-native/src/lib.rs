//! The app's Rust, an nshm of its own (`nsh.json` `"dependencies"`): what
//! `App.tsx` imports from `watibox-native`. Their TypeScript declarations are
//! generated from these types into `.nsh/types/watibox-native.d.ts`.

use nsh_core::prelude::*;

#[cfg(target_os = "macos")]
#[path = "menu_faces.rs"]
mod platform_faces;
#[cfg(not(target_os = "macos"))]
#[path = "platform_faces_stub.rs"]
mod platform_faces;

mod util;
mod files;

#[cfg(target_os = "macos")]
#[path = "platform_files.rs"]
mod platform_files;
#[cfg(not(target_os = "macos"))]
#[path = "platform_files_stub.rs"]
mod platform_files;

#[cfg(target_os = "macos")]
#[path = "voice.rs"]
mod platform_voice;
#[cfg(not(target_os = "macos"))]
#[path = "platform_voice_stub.rs"]
mod platform_voice;

/// What the nshm exports to TSX, imported from `watibox-native`.
#[native_module("watibox-native")]
fn native(registry: &mut Registry) {
    registry
        .module::<MenuFaces>()
        .module::<Voice>()
        .module::<Files>();
}

/// Reading a dropped file, and the media the panel plays and opens.
#[module]
pub struct Files;

#[module]
impl Files {
    /// `{"data","size","name"}` base64, or an empty string.
    pub fn read(uri: String) -> String {
        files::read(uri)
    }

    /// Writes base64 `data` as `name` in the media cache; its path, or `""`.
    pub fn save(name: String, data: String) -> String {
        files::save(name, data)
    }

    /// The cached path of `name`, or `""` when it was never saved.
    pub fn cached(name: String) -> String {
        files::cached(name)
    }

    /// Opens a saved path with its default app; false where nothing did.
    pub fn open(path: String) -> bool {
        files::open(path)
    }

    /// Shows a saved path in Finder; false where there is none.
    pub fn reveal(path: String) -> bool {
        files::reveal(path)
    }

    /// Opens a URL outside the app (a link, `tel:`, `mailto:`, a Flow).
    pub fn external(url: String) -> bool {
        files::external(url)
    }
}

/// Voice notes: records with AVAudioRecorder and returns base64.
#[module]
pub struct Voice;

#[module]
impl Voice {
    /// `authorized` | `undetermined` | `denied` | `restricted` | `unsupported`.
    pub fn status() -> String {
        platform_voice::status()
    }

    /// Asks the system for the microphone; the answer shows in `status`.
    pub fn request() -> bool {
        platform_voice::request()
    }

    /// Starts recording; false unless the microphone is allowed.
    pub fn start() -> bool {
        platform_voice::start()
    }

    /// Stops and returns `{"data","size","seconds"}`, or an empty string.
    pub fn stop() -> String {
        platform_voice::stop()
    }

    /// Stops and throws the recording away.
    pub fn cancel() {
        platform_voice::cancel()
    }
}

/// One status item per channel, in the menu bar.
///
/// `set` takes `id|hue|initial` per line; `poll` returns a click as
/// `{id,x,y,w,h}` (empty when none), for the panel to open beneath it.
#[module]
pub struct MenuFaces;

#[module]
impl MenuFaces {
    /// Rebuilds the faces; false where there is no menu bar (or no main thread).
    pub fn set(spec: String) -> bool {
        platform_faces::set(spec)
    }

    /// One queued click as JSON, or an empty string.
    pub fn poll() -> String {
        platform_faces::poll()
    }

    /// How many faces the menu bar actually holds.
    pub fn count() -> u32 {
        platform_faces::count()
    }

    /// Gives one face its picture (a cached local file path); without one it
    /// shows the tinted initials. The picture arrives after the faces, so the
    /// strip is updated in place.
    pub fn set_image(id: String, path: String) -> bool {
        platform_faces::set_image(id, path)
    }

    /// Draws one face shifted by `offset` points; TS runs the frames.
    pub fn shake(id: String, offset: f64) -> bool {
        platform_faces::shake(id, offset)
    }

    /// Removes every face.
    pub fn clear() {
        platform_faces::clear()
    }
}
