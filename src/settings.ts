// Two preferences, kept in the app's storage next to the session.

import { Storage } from "nsh";
import { lang, type Lang } from "./i18n";
import { setThemeMode, themeMode, type ThemeMode } from "./theme";

const KEY = "watibox.settings";

export interface Settings {
  lang: Lang;
  theme: ThemeMode;
}

export const DEFAULTS: Settings = { lang: "en", theme: "auto" };

export function readSettings(raw: string | null): Settings {
  if (!raw) return DEFAULTS;
  try {
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const next: Settings = { ...DEFAULTS };
    if (parsed.lang === "zh" || parsed.lang === "en") next.lang = parsed.lang;
    if (parsed.theme === "auto" || parsed.theme === "light" || parsed.theme === "dark") {
      next.theme = parsed.theme;
    }
    return next;
  } catch {
    return DEFAULTS;
  }
}

/** Applies what was saved. Called once, before the panel draws. */
export async function loadSettings(): Promise<void> {
  const settings = readSettings(await Storage.getItem(KEY).catch(() => null));
  lang.set(settings.lang);
  setThemeMode(settings.theme);
}

/** Applies a change and writes both values back. */
export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  if (patch.lang) lang.set(patch.lang);
  if (patch.theme) setThemeMode(patch.theme);
  const next: Settings = { lang: lang(), theme: themeMode() };
  await Storage.setItem(KEY, JSON.stringify(next)).catch(() => {});
}
