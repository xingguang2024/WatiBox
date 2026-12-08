// Voice-note playback: one player at a time, the panel's progress bars read
// the signals. `AudioPlayer` streams, so a nine-second note costs nothing until
// it plays; a note that fails (no `audio` grant, an unreadable file) says so
// instead of sitting dead.

import { AudioPlayer, signal } from "nsh";

/** The message id that is playing (one at a time). */
const current = signal("");
/** Positions, per message id, in seconds. */
const positions = signal<Record<string, number>>({});
/** Durations the players reported, per message id. */
const lengths = signal<Record<string, number>>({});
/** The last failure, as the panel shows it. */
export const playbackError = signal("");

let player: AudioPlayer | null = null;
let unsubscribes: (() => void)[] = [];
let playingId = "";

export function isPlaying(id: string): boolean {
  return current() === id;
}

/** How far along, 0 when it never played. */
export function positionOf(id: string): number {
  return positions()[id] ?? 0;
}

/** The length the player reported, or 0 while it is unknown. */
export function lengthOf(id: string): number {
  return lengths()[id] ?? 0;
}

export function stop(): void {
  for (const off of unsubscribes) {
    try {
      off();
    } catch {
      // A listener that already went is not an error.
    }
  }
  unsubscribes = [];

  if (player) {
    try {
      player.pause();
      player.dispose();
    } catch {
      // Disposing twice is fine.
    }
    player = null;
  }

  playingId = "";
  current.set("");
}

/** Plays `src` for `id`, or stops it when it is what plays now. */
export function toggle(id: string, src: string): void {
  playbackError.set("");

  if (playingId === id) {
    stop();
    return;
  }
  stop();

  if (!src) {
    playbackError.set("unavailable");
    return;
  }

  let next: AudioPlayer;
  try {
    next = new AudioPlayer(src);
  } catch (error) {
    playbackError.set(error instanceof Error ? error.message : "unavailable");
    return;
  }

  player = next;
  playingId = id;
  current.set(id);
  positions.update((map) => ({ ...map, [id]: 0 }));

  unsubscribes.push(
    next.on("load", (load) => {
      if (Number.isFinite(load.duration)) {
        lengths.update((map) => ({ ...map, [id]: load.duration }));
      }
    }),
    next.on("progress", (progress) => {
      positions.update((map) => ({ ...map, [id]: progress.currentTime }));
    }),
    next.on("end", () => {
      positions.update((map) => ({ ...map, [id]: 0 }));
      if (playingId === id) stop();
    }),
    next.on("error", (error) => {
      playbackError.set(error.code ?? "failed");
      if (playingId === id) stop();
    }),
  );

  // `play()` rejects asynchronously; report rather than lose it.
  void next.play().catch((error: unknown) => {
    playbackError.set(error instanceof Error ? error.message : "failed");
    if (playingId === id) stop();
  });
}
