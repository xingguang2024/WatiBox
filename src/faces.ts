// The menu-bar faces: one status item holding a strip of avatars, owned by the
// nshm. On platforms without a menu bar `MenuFaces.set` returns false and
// `poll` returns "" — the panel simply has no faces there.

import { signal } from "nsh";
import { MenuFaces } from "watibox-native";
import { ensure, pathOf, remember } from "./media";
import { log } from "./log";
import { avatarColorsHex } from "./theme";
import type { Channel } from "./types";

/** Hoy keeps a handful of faces in sight; more than five is noise. */
export const MAX_FACES = 5;

/** How many faces the menu bar actually took (0 where it has none). */
export const faceCount = signal(0);

/** Two letters for the face, the way the panel draws them. */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map((word) => word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** Pushes the current faces to the menu bar. Pictures follow separately
 * (`ensureFaceImages`): the strip is rebuilt on every `syncFaces`, and a
 * picture arriving mid-build would churn it; pushing one image at a time
 * updates a face in place instead. */
export function syncFaces(channels: Channel[], unread = 0): boolean {
  const shown = channels.slice(0, MAX_FACES);
  const lines = shown.map((channel) => {
    // The colours travel with the face so the menu bar matches the panel,
    // dark mode included (AppKit cannot read `hsl()`).
    const { bg, fg } = avatarColorsHex(channel.hue);
    const name = channel.name.replace(/\|/g, " ");
    return `${channel.id}|${Math.round(channel.hue)}|${initials(channel.name)}|${name}|${bg}|${fg}`;
  });
  const spec = [`unread=${unread}`, ...lines].join("\n");

  const ok = MenuFaces.set(spec);
  refreshFaceCount();
  void ensureFaceImages(shown);
  return ok;
}

/** Faces whose picture has been handed to the menu bar, by id and path. */
const pictured = new Map<string, string>();
/** Faces whose picture download is already under way. */
const fetching = new Set<string>();

/**
 * Downloads each shown channel's picture into the media cache and hands the
 * path to the strip, so a face stops being initials once its picture lands.
 * Already-cached pictures are handed over immediately; the rest arrive when
 * their download settles (the gate in `media.ts` keeps it to a few at once).
 */
async function ensureFaceImages(channels: Channel[]): Promise<void> {
  for (const channel of channels) {
    const existing = pictured.get(channel.id);
    const path =
      (channel.avatarFile ? pathOf(channel.avatarFile) : undefined) ??
      (channel.avatarUrl ? pathOf(cacheName(channel.avatarUrl)) : undefined);
    if (path) {
      if (existing !== path) {
        pictured.set(channel.id, path);
        MenuFaces.setImage(channel.id, path);
      }
      continue;
    }
    // Not cached yet: fetch it in the background, then push it once it lands.
    const file = channel.avatarFile;
    const url = channel.avatarUrl;
    if (fetching.has(channel.id)) continue;
    fetching.add(channel.id);
    void (async () => {
      try {
        const landed = file
          ? (await ensure(file)) ?? undefined
          : url
            ? await fetchToCache(url)
            : undefined;
        if (landed && pictured.get(channel.id) !== landed) {
          pictured.set(channel.id, landed);
          MenuFaces.setImage(channel.id, landed);
        }
      } catch (error) {
        log.debug("faces", "picture download failed", error);
      } finally {
        fetching.delete(channel.id);
      }
    })();
  }
}

/** A stable cache name for a picture URL, so a face's bytes are fetched once. */
function cacheName(url: string): string {
  let h = 5381;
  for (let i = 0; i < url.length; i++) h = ((h * 33) ^ url.charCodeAt(i)) >>> 0;
  const ext = /\.(jpe?g|png|webp|gif)(\?|$)/i.exec(url)?.[1] ?? "jpg";
  return `avatar-${h.toString(36)}.${ext.toLowerCase()}`;
}

/** Downloads a picture URL into the media cache; its path, or null. */
async function fetchToCache(url: string): Promise<string | undefined> {
  const cached = pathOf(cacheName(url));
  if (cached) return cached;
  const res = await fetch(url);
  if (!res.ok) return undefined;
  const bytes = Buffer.from(await res.arrayBuffer()).toString("base64");
  return remember(cacheName(url), bytes) ?? undefined;
}

/** The nshm builds the strip on the main queue, so read back what landed. */
export function refreshFaceCount(): void {
  faceCount.set(MenuFaces.count());
}

/** A new message: a short, decaying wiggle for that face. */
export function shakeFace(id: string): void {
  const frames: [number, number][] = [
    [0, -3],
    [45, 2.5],
    [90, -2],
    [135, 1.5],
    [180, -1],
    [240, 0],
  ];
  for (const [delay, offset] of frames) {
    setTimeout(() => MenuFaces.shake(id, offset), delay);
  }
}

export interface FaceClick {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One queued click, if any. */
export function pollFaceClick(): FaceClick | null {
  const raw = MenuFaces.poll();
  if (!raw) return null;
  try {
    const click = JSON.parse(raw) as FaceClick;
    return click && click.id ? click : null;
  } catch {
    return null;
  }
}

export function clearFaces(): void {
  MenuFaces.clear();
  faceCount.set(0);
}
