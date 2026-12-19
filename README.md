# WatiBox

A macOS menu-bar client for Wati's Team Inbox, built with [NSH](https://nsh.dev) (TSX) and a Rust `nshm` for the
AppKit bits the framework doesn't reach: the stacked-avatar status item, voice recording, and reading dropped files.

The product approach follows [Hoy](https://gethoy.app/), a native macOS menu-bar collaboration app: one persistent
surface in the menu bar, a small panel, and quick actions instead of a full inbox window. WatiBox applies that shape to
Wati's team-inbox workflow, keeping Wati as the backend and data model; [`docs/PRD.md`](./docs/PRD.md) records which Hoy
mechanisms were carried over and which were deliberately left out.

```sh
nsh run        # the panel; the session lives in the app's Storage, pasted in the connect sheet
nsh check      # type check
nsh test       # 63 tests, headless
nsh package --target macos
```

## What works

- **Menu bar**: the faces of the busiest channels, stacked and overlapping, each with its name on hover; a
  face wiggles when its channel gains unread messages. Left click opens the panel under it; right click
  gives "open inbox / quit". A face with a picture shows the picture (downloaded into the media cache and
  handed to the strip, cover-cropped into the circle); the initials are the fallback until it lands.
- **Panel**: 392×560, drag anywhere on the header, fades in from the tray and out on blur.
- **List**: 6 filter segments with counts, a search field, stacked avatar rail, load-more, all with hover/press motion.
- **Wati AI** stays pinned below search. Open it while signed in to ask a question, follow up in the same
  thread, stop a reply or start a new chat. The assistant uses the Ask Wati service and stays separate
  from customer messages, inbox counts and ticket actions. See [the integration notes](docs/PROGRESS.md#wati-ai).
- **Chat**: text, files (picker or drag a file onto the thread — press one to open it, right-click for Finder),
  photos with a lightbox, voice notes that play (the bundle declares `NSMicrophoneUsageDescription`, and the
  first press raises the grant prompt), WhatsApp templates rendered with header/body/footer/buttons/carousel,
  catalogs (`products`), order and payment details, limited-time offers, quotes, reactions, resend, saved
  replies, tags, ticket actions (assign / pending / resolved), contact sheet.
- **Data**: REST against `/{tenantId}/api/...`, plus a hand-written SignalR client for `/chat` — with the 20s list
  poll demoted to a 60s safety net while the hub is connected.

Status, evidence and the remaining gaps live in [`docs/PROGRESS.md`](./docs/PROGRESS.md).

## App icon

`assets/app-icon.png` (1024×1024) is drawn by `python3 tools/icon.py`: the menu-bar glyph — a speech bubble with
three dots — on Wati's green squircle. `nsh.json`'s `icon` points at it, so `nsh package` writes the `.icns` and the
Windows/Android sizes from the same file.

## Releasing

`.github/workflows/package.yml` runs on `v*` tags, pull requests and manual dispatches: it builds the `.app`, attaches
it to the run, and a tag also publishes a GitHub Release with the zip. A plain push to `main` does not trigger it — start
it from Actions → Package → Run workflow when a build from `main` is needed.

```sh
git tag v0.1.0 && git push origin v0.1.0
```

The workflow pins `nsh` (its lock and `nsh-core` are for 0.9.0) and runs `nsh check`, the test suite, then
`nsh package --target macos` — no `--arch`, so the package matches the runner's own processor.

`runs-on` is `macos-latest` unless the repository sets a `MACOS_RUNNER` variable: hosted image names differ per account
and plan, and a label the account does not offer fails the job before any step runs
(`The configuration 'macos-14-arm64-us-default' is not supported`). Set it under Settings → Secrets and variables →
Actions → Variables when the runner fleet has its own names.

The app is ad-hoc signed: it runs on the machine that built it and is stopped by Gatekeeper elsewhere. For distribution
pass `--sign "Developer ID Application: …"` (Hardened Runtime and a secure timestamp come with it) and notarize; for one
binary on both processors add `rustup target add x86_64-apple-darwin` and `--arch universal`.

## Layout

```text
App.tsx                 window, tray, panel, list/chat switch
src/
  api.ts                the REST transport (paths, auth, errors, the token refresh)
  live.ts               REST payloads ⇄ the panel's model, and every write
  state.ts              signals: channels, selection, filters, draft
  session.ts            paste-a-profile login, stored per user (with the token's lifetime)
  signalr.ts            hub client: handshake, 0x1E framing, ping, backoff
  log.ts                the app's log: a ring buffer and the console mirror
  files.ts, voice.ts    nshm wrappers (dropped files, recording)
  media.ts              the media cache: download, save, `file:` URIs, open/reveal
  playback.ts           the one voice-note player the cards drive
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
- **A list-shaped request takes a number** (`listSeq` in `live.ts`): a stale answer is dropped, not shown.
  The same goes for the search, which is debounced 200 ms and aborted when the query changes.
- **The token refresh is single-flight** (`api.refreshToken`). A 401 on six parallel count requests is one
  refresh; when the refresh token itself is dead, `api.sessionLost` fires and the panel goes back to demo
  data with the connect sheet open and the reason on it. Renewal follows the web app (`doTokenRefresh` in
  wati-frontend-app): the OAuth `refresh_token` grant against the identity provider, which rotates both
  tokens. A pasted profile with no refresh token renews through the tenant endpoint instead — but only
  while the access token is still alive, which is why the panel renews ahead of expiry (`renewIfDue`, a
  minute tick; due at half the lifetime or five minutes out) rather than waiting for a 401.
- **A contact picture is a URL or a file name** (`avatarOf` in `live.ts`): real tenants send both
  (`https://…` and `data/images/….jpg`). The file form downloads through the media cache like an
  attachment; the URL form loads in the background over the tint. The menu-bar strip takes the same
  pictures (`MenuFaces.setImage`): `faces.ts` downloads them into the cache and pushes each path as it
  lands, so a face becomes its picture in place without rebuilding the strip.
- **Media downloads are gated** (`media.ts`: 4 at a time, cancelled when the bubble scrolls away) and the
  cache is trimmed to 500 MB by the nshm. A dropped file over 64 MB is refused before it is read.
- **The thread is an inverted `List`** (`src/ui/Chat.tsx`): newest at index 0, which the list puts at the bottom and
  opens at. Feed it newest first (`buildRows` reverses for you, and moves each day's separator in front of its own
  messages). `footer` is the *top* in an inverted list — that is where the "Earlier messages" button lives — and
  `onLoadMore` fires near the top, i.e. for the older page. The list keeps its distance from the end as messages
  arrive, so there is no `scrollToEnd` and no scroll anchor to maintain.
- **Every user-visible string goes through `i18n.ts`**, with the key in `locales.ts` for each language; a
  missing translation falls back to English, so adding the English key is the minimum.
- The API is an internal UI contract with no compatibility promise: `live.ts` treats every field as optional and
  degrades to a placeholder rather than throwing.
- Ticket endpoints take a **ticket id**, not a conversation id.
- **If the nshm's generated declarations look stale** (`Files.save is not a function` in `nsh check`, a d.ts that keeps an old signature), rebuild with the official toolchain's cargo: `rm -f .nsh/rust/description.json .nsh/types/watibox-native.d.ts` then
  `PATH="$(rustup which --toolchain 1.97.1 cargo 2>/dev/null | xargs dirname):$PATH" nsh build`. A non-stock
  cargo on `PATH` (this machine had a patched one) can serve a cached "describe" binary and write yesterday's
  declarations.
