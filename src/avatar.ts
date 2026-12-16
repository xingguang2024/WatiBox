// Contact pictures: which URLs have arrived, and which have not.
//
// The state has to live at module scope, not in the Avatar body — the list
// re-renders its rows freely, and a signal created per render would forget
// every load. The version bump is what a render reads to know a picture is up.

import { signal } from "nsh";

export type AvatarState = "pending" | "loaded" | "failed";

const states = new Map<string, AvatarState>();
/** Bumped whenever a picture lands, so rows re-read their face. */
const version = signal(0);

export function avatarState(uri: string): AvatarState {
  // Reading the version subscribes the caller (a row) to landing pictures.
  version();
  return states.get(uri) ?? "pending";
}

/** Records the outcome of a load; a failure is not retried until the next session. */
export function whenAvatar(uri: string, ok: boolean): void {
  if (!uri) return;
  const next: AvatarState = ok ? "loaded" : "failed";
  if (states.get(uri) === next) return;
  states.set(uri, next);
  version.update((n) => n + 1);
}

/** For tests and for a session change: forget everything. */
export function clearAvatars(): void {
  states.clear();
  version.update((n) => n + 1);
}
