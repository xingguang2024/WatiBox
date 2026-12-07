# WatiBox

A macOS menu-bar client for Wati's Team Inbox, built with [NSH](https://nsh.dev) (TSX) and a Rust `nshm` for the
AppKit bits the framework doesn't reach: the stacked-avatar status item, voice recording, and reading dropped files.

```sh
nsh run        # the panel; the session lives in the app's Storage, pasted in the connect sheet
nsh check      # type check
nsh test       # 49 tests, headless
nsh package --target macos
```

## What works

- **Menu bar**: the faces of the busiest channels, stacked and overlapping, each with its name on hover; a face
  wiggles when its channel gains unread messages. Left click opens the panel under it; right click gives
  "open inbox / quit".
- **Panel**: 392×560, drag anywhere on the header, fades in from the tray and out on blur.
- **List**: 6 filter segments with counts, a search field, stacked avatar rail, load-more, all with hover/press motion.
- **Chat**: text, files (picker or drag a file onto the thread), voice notes, WhatsApp templates rendered with
  header/body/footer/buttons/carousel, quotes, reactions, resend, saved replies, tags, ticket actions
  (assign / pending / resolved), contact sheet.
- **Data**: REST against `/{tenantId}/api/...`, plus a hand-written SignalR client for `/chat` — with the 20s list
  poll demoted to a 60s safety net while the hub is connected.

Status, evidence and the remaining gaps live in [`docs/PROGRESS.md`](./docs/PROGRESS.md).

## Releasing

`.github/workflows/package.yml` builds the `.app` on every push to `main` and attaches it to the run; pushing a `v*` tag also
publishes a GitHub Release with the zip.

```sh
git tag v0.1.0 && git push origin v0.1.0
```

The workflow pins `nsh` (its lock and `nsh-core` are for 0.8.1) and runs `nsh check`, the test suite, then
`nsh package --target macos --arch arm64`. The app is ad-hoc signed; for distribution outside your own machines add
`--sign "Developer ID Application: …"` and notarize.

## Layout

```text
App.tsx                 window, tray, panel, list/chat switch
src/
  api.ts                the REST transport (paths, auth, errors)
  live.ts               REST payloads ⇄ the panel's model, and every write
  state.ts              signals: channels, selection, filters, draft
  session.ts            paste-a-profile login, stored per user
  signalr.ts            hub client: handshake, 0x1E framing, ping, backoff
  files.ts, voice.ts    nshm wrappers (dropped files, recording)
  motion.ts             durations, easing, the mount-then-flip helper
  ui/                   Avatar, ChannelList, ChannelRail, Chat, Composer, sheets…
ext/watibox-native/   the Rust half: menu_faces, voice, files, util
docs/                   PRD, API map, capability matrix, MVP log, PROGRESS, shots/
tools/                  screenshot and drop-a-file tests
```

## Notes for whoever picks this up

- **Signals are read in JSX expressions, not component bodies.** A `const x = someSignal()` in the body is computed
  once; the UI then never updates. This bit us twice.
- **Every write that can reject must be caught at the call site.** `void someAsyncFn()` does not.
- The API is an internal UI contract with no compatibility promise: `live.ts` treats every field as optional and
  degrades to a placeholder rather than throwing.
- Ticket endpoints take a **ticket id**, not a conversation id.
