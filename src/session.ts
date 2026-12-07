// The Wati session: tenant, API host and tokens, kept in the app's storage.
//
// The profile JSON pasted from the web app carries the token; the API host is
// not in it (the profile's `frontEndUrl` is the browser app), so it is derived
// from that host and can be edited in the connect sheet. Note: `Storage` is a
// plain key-value store — a Keychain-backed nshm is still the plan (PRD §12).

import { t } from "./i18n";
import { Storage } from "nsh";

const KEY = "wati.session.v1";

export interface Session {
  /** `https://mt-dev-inbox-server.watiapp.io` (no trailing slash). */
  host: string;
  tenantId: string;
  token: string;
  refreshToken?: string;
  email?: string;
  /** Epoch ms; the dev tokens carry a 30-minute `exp`. */
  expiresAt?: number;
  savedAt: number;
}

interface ProfileLike {
  tenantId?: string;
  email?: string;
  token?: string;
  refreshToken?: string;
  tokenExpiresAt?: number;
  frontEndUrl?: string;
  idTokenClaims?: { exp?: number; tenant_id?: string; email?: string };
}

/** Keeps only the origin: people paste `…/100110` (or the whole API URL) and
 * the tenant is added again on every request, which 404s. */
export function normalizeHost(raw: string): string {
  let value = raw.trim();
  if (!value) return "";
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.host}`;
  } catch {
    return "";
  }
}

/** The API lives one `-server` away from the web app: `live-mt.wati.io` →
 * `live-mt-server.wati.io`, `mt-dev-inbox.watiapp.io` → `mt-dev-inbox-server.watiapp.io`. */
export function deriveApiHost(frontEndUrl: string | undefined): string {
  if (!frontEndUrl) return "";
  try {
    const host = new URL(frontEndUrl).hostname;
    if (host.startsWith("api.")) return `https://${host}`;
    // `app.example.com` keeps its own convention instead of gaining a dash.
    if (host.startsWith("app.")) return `https://${host.replace(/^app\./, "api.")}`;
    const [first, ...rest] = host.split(".");
    if (rest.length >= 2) return `https://${first}-server.${rest.join(".")}`;
    return `https://${host}`;
  } catch {
    return "";
  }
}

/** Parses the profile JSON pasted from the web app. Throws with a readable message. */
export function parseProfile(text: string, hostOverride?: string): Session {
  let data: ProfileLike;
  try {
    data = JSON.parse(text) as ProfileLike;
  } catch {
    throw new Error(t("err.badJson"));
  }

  const token = data.token;
  if (!token) throw new Error(t("err.noToken"));

  const tenantId = data.tenantId ?? data.idTokenClaims?.tenant_id;
  if (!tenantId) throw new Error(t("err.noTenant"));

  const host = normalizeHost((hostOverride ?? "").trim() || deriveApiHost(data.frontEndUrl));
  if (!host) throw new Error(t("err.noHost"));

  const expiresAt = data.tokenExpiresAt
    ? data.tokenExpiresAt * 1000
    : data.idTokenClaims?.exp
      ? data.idTokenClaims.exp * 1000
      : undefined;

  return {
    host: host.replace(/\/+$/, ""),
    tenantId,
    token,
    refreshToken: data.refreshToken,
    email: data.email ?? data.idTokenClaims?.email,
    expiresAt,
    savedAt: Date.now(),
  };
}

export async function loadSession(): Promise<Session | null> {
  try {
    const raw = await Storage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed.token || !parsed.tenantId) return null;
    // A session saved before host normalisation may still carry `/<tenant>`.
    const host = normalizeHost(parsed.host);
    return host ? { ...parsed, host } : null;
  } catch {
    return null;
  }
}

export async function saveSession(session: Session | null): Promise<void> {
  if (!session) {
    await Storage.removeItem(KEY);
    return;
  }
  await Storage.setItem(KEY, JSON.stringify(session));
}

export function isExpired(session: Session, skewMs = 60_000): boolean {
  return session.expiresAt !== undefined && Date.now() > session.expiresAt - skewMs;
}
