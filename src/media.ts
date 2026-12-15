// Media in the thread — pictures, documents, voice notes. The bytes come from
// the API (a `fileName` the file endpoints take) or from our own send (base64,
// already in hand); the nshm writes them into the media cache and everything
// that shows them (`Image`, `AudioPlayer`, Preview) reads that path.

import { signal } from "nsh";
import { downloadMedia } from "./api";
import { Files } from "watibox-native";
import { cachedPath, openPath, revealPath, saveBytes } from "./files";

/** Saved paths, per file name: the published signal drives the UI. */
const paths = signal<Record<string, string>>({});
/** Names whose bytes never arrived, and why (no session, a 404, a timeout). */
const missing = signal<Record<string, string>>({});
const inflight = new Map<string, Promise<string | null>>();
/** What the nshm already had, read once per name. */
const known = new Map<string, string>();

/** How many downloads may run at once. A long thread scrolling into view
 * mounts every image bubble, and each asks for its bytes; without a gate
 * that is dozens of concurrent multi-megabyte requests. */
const MAX_CONCURRENT = 4;
let active = 0;
const waiting: (() => void)[] = [];

/** Resolves when a slot frees up. */
function acquire(): Promise<void> {
  if (active < MAX_CONCURRENT) {
    active += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => waiting.push(resolve));
}

function release(): void {
  const next = waiting.shift();
  if (next) next();
  else active -= 1;
}

function publish(name: string, path: string): void {
  known.set(name, path);
  paths.update((map) => ({ ...map, [name]: path }));
}

/** A `file:` URI for a path: `Image`, `AudioPlayer` and Preview all take one. */
export function fileUri(path: string): string {
  if (!path) return "";
  if (/^[a-z]+:/i.test(path) && !path.startsWith("/")) return path;
  const parts = path.split("/").map((part, index) => (index === 0 ? "" : encodeURIComponent(part)));
  return `file://${parts.join("/")}`;
}

/** The cached path of `name`, when its bytes are already on disk. */
export function pathOf(name: string | undefined): string | undefined {
  if (!name) return undefined;
  const hit = known.get(name) ?? paths()[name];
  if (hit) return hit;

  const cached = cachedPath(name);
  if (cached) {
    known.set(name, cached);
    return cached;
  }
  return undefined;
}

/** What `Image`/`AudioPlayer` should load for `name`, when it is there. */
export function uriOf(name: string | undefined): string | undefined {
  const path = pathOf(name);
  return path ? fileUri(path) : undefined;
}

/** Whether those bytes could not be had (so the card stops asking). */
/** Why the bytes never came, when they did not. */
export function missingReason(name: string | undefined): string {
  return name ? missing()[name] ?? "" : "";
}

/** Whether those bytes could not be had (so the card stops asking). A download
 * that was cancelled because its bubble scrolled away is not a failure: the
 * next time it comes into view it asks again. */
export function isMissing(name: string | undefined): boolean {
  if (!name) return false;
  const reason = missing()[name];
  return Boolean(reason) && reason !== "cancelled";
}

/** Forgets that `name` failed to load, so the next `ensure` tries again. */
export function retryMedia(name: string | undefined): void {
  if (!name) return;
  missing.update((map) => {
    const next = { ...map };
    delete next[name];
    return next;
  });
}

/** Keeps bytes we already hold — a voice note we just recorded, a file we sent. */
export function remember(name: string, base64: string): string | null {
  if (!name || !base64) return null;
  const existing = pathOf(name);
  if (existing) return existing;

  const path = saveBytes(name, base64);
  if (!path) return null;
  publish(name, path);
  return path;
}

function markMissing(name: string, reason = ""): void {
  missing.update((map) => ({ ...map, [name]: reason }));
}

/**
 * The bytes of `name`, downloading them once. `also` is a second name the same
 * bytes may answer to: rows disagree about whether the handle is `data` or
 * `media.fileName`, so the second is tried when the first 404s.
 *
 * `signal` cancels a download nobody is waiting for any more (the bubble
 * scrolled away before its turn came).
 */
export async function ensure(
  name: string,
  also?: string,
  options: { signal?: AbortSignal | null } = {},
): Promise<string | null> {
  const have = pathOf(name) ?? (also ? pathOf(also) : undefined);
  if (have) return have;
  if (isMissing(name)) return null;

  const running = inflight.get(name);
  if (running) return running;

  const task = (async () => {
    let reason = "";
    await acquire();
    try {
      if (options.signal?.aborted) {
        markMissing(name, "cancelled");
        return null;
      }
      for (const candidate of also && also !== name ? [name, also] : [name]) {
        try {
          const data = await downloadMedia(candidate, { signal: options.signal ?? null });
          const path = data ? saveBytes(candidate, data) : null;
          if (!path) continue;
          publish(name, path);
          return path;
        } catch (error) {
          // Try the other name before giving up on the file.
          reason = error instanceof Error ? error.message : String(error);
        }
      }
      markMissing(name, reason);
      return null;
    } finally {
      release();
    }
  })().finally(() => {
    // Cleared when it settles, so a later attempt can try again.
    inflight.delete(name);
  });

  inflight.set(name, task);
  return task;
}

/** Hands an attachment to the system: Preview for a PDF, the player for an m4a. */
export async function openAttachment(name: string | undefined): Promise<boolean> {
  if (!name) return false;
  const path = await ensure(name);
  return path ? openPath(path) : false;
}

/** Saves an attachment (when it is not here yet) and shows it in Finder. */
export async function revealAttachment(name: string | undefined): Promise<boolean> {
  if (!name) return false;
  const path = await ensure(name);
  return path ? revealPath(path) : false;
}

/** Opens a link, a `tel:` or a `mailto:` with the system's own app. */
export function openExternal(url: string | undefined): boolean {
  if (!url) return false;
  try {
    return Files.external(url);
  } catch {
    return false;
  }
}
