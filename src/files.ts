// Dropped files arrive as `file:` URLs; the nshm reads the bytes.

import { Files } from "watibox-native";

export interface DroppedFile {
  name: string;
  size: number;
  mime: string;
  /** base64 */
  data: string;
}

const MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  zip: "application/zip",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  mp4: "video/mp4",
  mov: "video/quicktime",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
};

export function mimeFor(name: string): string {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  return MIME[ext] ?? "application/octet-stream";
}

/** Reads one dropped `file:` URL; null when it cannot be read, and a
 * `too_big` marker when it is over the native limit (so the error can say
 * how big, not just "unreadable"). */
export interface DroppedFile {
  name: string;
  size: number;
  mime: string;
  /** base64 */
  data: string;
}

export interface DroppedTooBig {
  tooBig: true;
  size: number;
}

export function readDropped(uri: string): DroppedFile | DroppedTooBig | null {
  const raw = Files.read(uri);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { data?: string; size: number; name?: string; error?: string };
    if (parsed.error === "too_big") return { tooBig: true, size: parsed.size };
    if (!parsed.data || !parsed.name) return null;
    return {
      name: parsed.name,
      size: parsed.size,
      mime: mimeFor(parsed.name),
      data: parsed.data,
    };
  } catch {
    return null;
  }
}

/** Writes base64 bytes into the media cache; the path, or null. */
export function saveBytes(name: string, data: string): string | null {
  if (!name || !data) return null;
  try {
    const path = Files.save(name, data);
    return path || null;
  } catch {
    return null;
  }
}

/** The cached path of a file already written, or null. */
export function cachedPath(name: string): string | null {
  if (!name) return null;
  try {
    const path = Files.cached(name);
    return path || null;
  } catch {
    return null;
  }
}

/** Opens a cached file with its default app; false where nothing opened it. */
export function openPath(path: string): boolean {
  try {
    return Files.open(path);
  } catch {
    return false;
  }
}

/** Shows a cached file in Finder. */
export function revealPath(path: string): boolean {
  try {
    return Files.reveal(path);
  } catch {
    return false;
  }
}
