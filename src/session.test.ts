import { expect, test } from "nsh/test";
import { deriveApiHost, normalizeHost, parseProfile } from "./session";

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
