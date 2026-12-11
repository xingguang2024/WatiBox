// Small formatters. Dates are formatted by hand so the panel reads the same
// whether or not the platform's Intl data is there.

import { dateLabel, lang, t, tf, weekday } from "./i18n";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export function clock(at: number): string {
  const d = new Date(at);
  const h = d.getHours();
  const m = d.getMinutes();
  return `${h < 10 ? "0" : ""}${h}:${m < 10 ? "0" : ""}${m}`;
}

/** `12:04` today, `昨天`, `周二`, or `3月8日`. */
export function dayLabel(at: number): string {
  const now = Date.now();
  const d = new Date(at);
  if (sameDay(at, now)) return t("time.today");
  if (sameDay(at, now - DAY)) return t("time.yesterday");
  if (now - at < 6 * DAY) return weekday(d.getDay());
  return dateLabel(d);
}

export function sameDay(a: number, b: number): boolean {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

/** `12:04` today, `昨天`, `周二`, `3/8`. */
export function listTime(at: number): string {
  if (sameDay(at, Date.now())) return clock(at);
  if (sameDay(at, Date.now() - DAY)) return t("time.yesterday");
  if (Date.now() - at < 6 * DAY) return dayLabel(at);
  const d = new Date(at);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/** `剩 2h 14m`, `剩 9m`, `窗口已关闭`. */
export function windowLeft(closesAt: number): string {
  const left = closesAt - Date.now();
  if (left <= 0) return t("time.windowClosed");

  const h = Math.floor(left / HOUR);
  const m = Math.floor((left % HOUR) / MIN);
  const body =
    left < HOUR
      ? `${Math.max(1, Math.floor(left / MIN))}m`
      : m > 0
        ? `${h}h ${m}m`
        : `${h}h`;
  return tf("time.left", { n: body });
}

/** A one-line preview for the channel list. */
export function preview(text: string, max = 34): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

/** `12 KB`, `3.4 MB`. */
export function bytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/** `invoice.pdf` → `PDF`. */
export function extension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toUpperCase().slice(0, 4) : "FILE";
}

/** `0:07`, `1:42`. */
export function duration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

/** A URL in a message, as the web inbox finds them: http(s), bare domains with a
 * common top-level domain, and `www.` — enough to make a pasted link tappable
 * without turning every word with a dot into one. */
const URL_PATTERN =
  /((?:https?:\/\/|www\.)[^\s<>"']+[^\s<>"'.,;:!?)]|(?:[a-z0-9-]+\.)+(?:com|net|org|io|dev|app|co|ai|info|biz)(?:\/[^\s<>"']*[^\s<>"'.,;:!?)]|\/)?)/gi;

export interface TextSegment {
  text: string;
  /** Set when this segment is a link; the address to open. */
  url?: string;
}

/** Splits a message into text and links, in order. */
export function linkify(text: string): TextSegment[] {
  const out: TextSegment[] = [];
  let last = 0;

  for (const match of text.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0;
    const raw = match[0];
    if (start > last) out.push({ text: text.slice(last, start) });
    out.push({ text: raw, url: /^https?:\/\//i.test(raw) ? raw : `https://${raw}` });
    last = start + raw.length;
  }

  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

export interface RichSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
}

/**
 * WhatsApp's own markup, which templates arrive in: `*bold*`, `_italic_`,
 * `~strike~`. Line breaks are kept, as the web inbox keeps them.
 */
export function whatsappText(text: string): RichSegment[] {
  const out: RichSegment[] = [];
  const pattern = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g;
  let last = 0;

  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    const raw = match[0];
    if (start > last) out.push({ text: text.slice(last, start) });
    const inner = raw.slice(1, -1);
    if (raw.startsWith("*")) out.push({ text: inner, bold: true });
    else if (raw.startsWith("_")) out.push({ text: inner, italic: true });
    else out.push({ text: inner, strike: true });
    last = start + raw.length;
  }

  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}
