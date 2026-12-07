// The panel's palette. Its light side follows Wati's own tokens (tailwind
// config: green #2BC666 / #23A455 / #00E785, bed #F6F7F6, hair #E7E9E8, ink
// #1B1D1C / #505451 / #848A86), so the app sits next to the web inbox without
// looking like a different product. Dark keeps the same green, tuned for a dark
// bed. One accent does the interactive work: buttons, the open channel, unread.
//
// `scheme` is the single source of truth: `App` syncs it from `colorScheme()`
// and the window subtree reads it (reading `colorScheme()` inside a window is
// unreliable — the web host answers "dark" there regardless).

import { signal } from "nsh";

export type Scheme = "light" | "dark";

export const scheme = signal<Scheme>("light");

export type ThemeMode = "auto" | "light" | "dark";

/** What the user picked in settings; `auto` follows the system. */
export const themeMode = signal<ThemeMode>("auto");

export function syncScheme(value: string): void {
  const next: Scheme = value === "dark" ? "dark" : "light";
  if (scheme() !== next) scheme.set(next);
}

/** What the platform says, remembered for when the user switches back to auto. */
let systemScheme: Scheme = "light";

/** The system changed appearance: only `auto` listens. */
export function applySystemScheme(value: string): void {
  systemScheme = value === "dark" ? "dark" : "light";
  if (themeMode() === "auto") syncScheme(value);
}

/** The user picked a mode. `auto` re-reads what the platform last said. */
export function setThemeMode(mode: ThemeMode): void {
  themeMode.set(mode);
  const next: Scheme = mode === "auto" ? systemScheme : mode;
  if (scheme() !== next) scheme.set(next);
}

export interface Palette {
  /** The app's bed, behind the panel. */
  canvas: string;
  /** The panel itself. */
  surface: string;
  text: string;
  sub: string;
  faint: string;
  hair: string;
  /** A 5.5% wash for chips, fields and day pills. */
  chip: string;
  accent: string;
  accentSoft: string;
  bubbleIn: string;
  bubbleOut: string;
  onBubbleOut: string;
  warn: string;
  danger: string;
  /** Popup drop shadows. */
  shadow: string;
}

export function palette(): Palette {
  if (scheme() === "dark") {
    return {
      canvas: "#0D0D0D",
      surface: "#191918",
      text: "rgba(255,255,255,0.90)",
      sub: "rgba(255,255,255,0.55)",
      faint: "rgba(255,255,255,0.34)",
      hair: "rgba(255,255,255,0.09)",
      chip: "rgba(255,255,255,0.10)",
      accent: "#2BC666",
      accentSoft: "rgba(43,198,102,0.18)",
      bubbleIn: "#262625",
      bubbleOut: "#1B4B36",
      onBubbleOut: "#E7F5EC",
      warn: "#E0B15A",
      danger: "#FF6B60",
      shadow: "rgba(0,0,0,0.55)",
    };
  }
  return {
    canvas: "#EDEFEE",
    surface: "#FFFFFF",
    text: "#1B1D1C",
    sub: "#505451",
    faint: "#848A86",
    hair: "#E7E9E8",
    chip: "#F6F7F6",
    accent: "#23A455",
    accentSoft: "#EBF7F0",
    bubbleIn: "#F6F7F6",
    bubbleOut: "#E4F7EC",
    onBubbleOut: "#12503A",
    warn: "#A16207",
    danger: "#D93025",
    shadow: "rgba(27,29,28,0.18)",
  };
}

/** Faces are near-neutral: a hint of the channel's hue, not a colour block. */
function avatarNumbers(hue: number): { bg: [number, number, number]; fg: [number, number, number] } {
  return scheme() === "dark"
    ? { bg: [hue, 14, 24], fg: [hue, 12, 78] }
    : { bg: [hue, 18, 90], fg: [hue, 14, 36] };
}

const hsl = (t: [number, number, number]) => `hsl(${t[0]} ${t[1]}% ${t[2]}%)`;

export function avatarColors(hue: number): { bg: string; fg: string } {
  const n = avatarNumbers(hue);
  return { bg: hsl(n.bg), fg: hsl(n.fg) };
}

/** The same two colours as hex — the menu bar's AppKit view cannot read `hsl()`. */
export function avatarColorsHex(hue: number): { bg: string; fg: string } {
  const n = avatarNumbers(hue);
  return { bg: hslToHex(n.bg), fg: hslToHex(n.fg) };
}

function hslToHex([h, sPercent, lPercent]: [number, number, number]): string {
  const s = sPercent / 100;
  const l = lPercent / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r, g, b] =
    hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  const to = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v + m)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}


/** Hoy's Face Colors: the panel takes a 6% wash of the open channel's hue.
 * `null` (the list) stays neutral. */
export function surfaceFor(hue: number | null): string {
  if (hue === null) return palette().surface;
  return scheme() === "dark" ? `hsl(${hue} 14% 12%)` : `hsl(${hue} 32% 97.5%)`;
}