// The Wati session: tenant, API host and tokens, kept in the app's storage.
//
// The profile JSON pasted from the web app carries the token; the API host is
// not in it (the profile's `frontEndUrl` is the browser app), so it is derived
// from that host and can be edited in the connect sheet. Note: `Storage` is a
// plain key-value store — shared by launch and renewal.

import { t } from "./i18n";
import { Storage } from "nsh";

const KEY = "wati.session.v1";

export interface Session {
  /** `https://mt-dev-inbox-server.watiapp.io` (no trailing slash). */
  host: string;
  tenantId: string;
  token: string;
  /** The OIDC refresh token from the login that issued `token`. Rotated on
   * every refresh; without it a dead access token cannot be revived. */
  refreshToken?: string;
  email?: string;
  /** When `token` was issued (epoch seconds), as the web app records it, so
   * the refresh lead can be half the lifetime rather than a fixed guess. */
  tokenIssuedAt?: number;
  /** When `token` expires (epoch milliseconds). */
  expiresAt?: number;
  lastRefreshAt?: number;
  savedAt: number;
}

interface ProfileLike {
  tenantId?: string;
  email?: string;
  token?: string;
  refreshToken?: string;
  tokenExpiresAt?: number;
  tokenIssuedAt?: number;
  frontEndUrl?: string;
  idTokenClaims?: { exp?: number; iat?: number; tenant_id?: string; email?: string };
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

/** Unverified claims are only scheduling hints. The server validates credentials. */
function jwtTimes(token: string): { iat?: number; exp?: number } {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return {};
    const raw = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(raw + "=".repeat((4 - raw.length % 4) % 4)));
    return {
      iat: typeof claims.iat === "number" ? claims.iat : undefined,
      exp: typeof claims.exp === "number" ? claims.exp : undefined,
    };
  } catch {
    return {};
  }
}

export function withTokenTimes(session: Session): Session {
  const { iat, exp } = jwtTimes(session.token);
  return {
    ...session,
    tokenIssuedAt: session.tokenIssuedAt ?? iat,
    expiresAt: session.expiresAt ?? (exp === undefined ? undefined : exp * 1000),
  };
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
  // The web app stamps the issue time next to the expiry (`getTokenLifetime`),
  // which is what `isTokenRefreshDue` measures the half-life from.
  const tokenIssuedAt = data.tokenIssuedAt ?? (data.idTokenClaims?.iat ? data.idTokenClaims.iat : undefined);

  return withTokenTimes({
    host: host.replace(/\/+$/, ""),
    tenantId,
    token,
    refreshToken: data.refreshToken,
    email: data.email ?? data.idTokenClaims?.email,
    tokenIssuedAt,
    expiresAt,
    savedAt: Date.now(),
  });
}

export async function loadSession(): Promise<Session | null> {
  try {
    const raw = await Storage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    if (!parsed.token || !parsed.tenantId) return null;
    // A session saved before host normalisation may still carry `/<tenant>`.
    const host = normalizeHost(parsed.host);
    return host ? withTokenTimes({ ...parsed, host }) : null;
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

/** The web lead is capped at half the lifetime for short-lived tokens. */
export function nextRefreshAt(session: Session): number {
  const { expiresAt, tokenIssuedAt } = session;
  if (expiresAt === undefined) return (session.lastRefreshAt ?? session.savedAt) + 15 * 60_000;
  const lifetime = tokenIssuedAt === undefined ? Infinity : expiresAt - tokenIssuedAt * 1000;
  return expiresAt - Math.min(Math.max(0, lifetime / 2), 5 * 60_000);
}

export function isRefreshDue(session: Session | null): boolean {
  return !!session && Date.now() >= nextRefreshAt(session);
}
