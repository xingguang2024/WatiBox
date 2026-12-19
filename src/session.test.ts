import { expect, test } from "nsh/test";
import { deriveApiHost, isRefreshDue, nextRefreshAt, normalizeHost, parseProfile } from "./session";

test("the API host is the web host one -server away", () => {
  expect(deriveApiHost("https://live-mt.wati.io/308155")).toBe("https://live-mt-server.wati.io");
  expect(deriveApiHost("https://mt-dev-inbox.watiapp.io/100011")).toBe(
    "https://mt-dev-inbox-server.watiapp.io",
  );
  expect(deriveApiHost("https://app.example.com")).toBe("https://api.example.com");
  expect(deriveApiHost("https://api.example.com")).toBe("https://api.example.com");
});

test("a pasted host loses its tenant path", () => {
  expect(normalizeHost("https://live-mt-server.wati.io/308155")).toBe("https://live-mt-server.wati.io");
  expect(normalizeHost("live-mt-server.wati.io")).toBe("https://live-mt-server.wati.io");
});

test("a profile with only a token and a tenant parses", () => {
  const session = parseProfile(
    JSON.stringify({ tenantId: "308155", token: "abc", frontEndUrl: "https://live-mt.wati.io/308155" }),
  );
  expect(session.host).toBe("https://live-mt-server.wati.io");
  expect(session.tenantId).toBe("308155");
});

test("the pasted profile's lifetime is kept for the renewal lead", () => {
  const session = parseProfile(
    JSON.stringify({
      tenantId: "100374",
      token: "abc",
      refreshToken: "rt",
      tokenIssuedAt: 1000,
      tokenExpiresAt: 4600,
      frontEndUrl: "https://mt-dev-analytics.watiapp.io/100374",
    }),
  );
  expect(session.refreshToken).toBe("rt");
  expect(session.tokenIssuedAt).toBe(1000);
  expect(session.expiresAt).toBe(4600000);
});

test("a refresh is due at half the lifetime, or five minutes out", () => {
  const hour = { token: "t", tokenIssuedAt: 0, expiresAt: 3_600_000, savedAt: 0, host: "https://x", tenantId: "1" };
  // 30 minutes in: not yet. 55 minutes in (5 min left): due.
  const now = Date.now;
  try {
    let t = 30 * 60_000;
    Date.now = () => t;
    expect(isRefreshDue(hour)).toBe(false);
    t = 55 * 60_000;
    expect(isRefreshDue(hour)).toBe(true);
    // No issue stamp: the five-minute lead alone decides.
    t = 3_600_000 - 4 * 60_000;
    expect(isRefreshDue({ ...hour, tokenIssuedAt: undefined })).toBe(true);
    t = 3_600_000 - 6 * 60_000;
    expect(isRefreshDue({ ...hour, tokenIssuedAt: undefined })).toBe(false);
    // Opaque credentials use their own fifteen-minute schedule.
    expect(isRefreshDue({ ...hour, expiresAt: undefined })).toBe(true);
  } finally {
    Date.now = now;
  }
});

test("JWT timestamps fill in missing profile lifetime without overriding explicit values", () => {
  const profile = { tenantId: "1", token: "x.eyJpYXQiOjEwMDAsImV4cCI6NDYwMH0.x" };
  const session = parseProfile(JSON.stringify(profile), "https://example.com");
  expect(session.tokenIssuedAt).toBe(1000);
  expect(session.expiresAt).toBe(4600000);
  expect(parseProfile(JSON.stringify({ ...profile, tokenExpiresAt: 5000 }), session.host).expiresAt).toBe(5000000);
});

test("opaque tokens renew every fifteen minutes from import or the last rotation", () => {
  const session = parseProfile('{"tenantId":"1","token":"opaque"}', "https://example.com");
  expect(nextRefreshAt(session)).toBe(session.savedAt + 900000);
  expect(nextRefreshAt({ ...session, lastRefreshAt: 1000000 })).toBe(1900000);
});
