// Dropped files arrive as `file:` URLs; the nshm reads the bytes.

import { Files } from "watiinbox-native";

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

/** Reads one dropped `file:` URL; null when it cannot be read. */
export function readDropped(uri: string): DroppedFile | null {
  const raw = Files.read(uri);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { data: string; size: number; name: string };
    if (!parsed.data) return null;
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
