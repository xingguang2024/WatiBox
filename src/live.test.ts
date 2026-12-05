// The mapping layer is pure, so it is worth pinning: field shapes here come
// from an internal API that has no compatibility promise (docs/api-map.md).
import { expect, test } from "nsh/test";
import { toChannel, toMessage, toMs } from "./live";
import { deriveApiHost, normalizeHost, parseProfile } from "./session";

test("derives the API host from the web app's URL", () => {
  expect(deriveApiHost("https://mt-dev-inbox.watiapp.io/100024")).toBe("https://mt-dev-inbox-server.watiapp.io");
  expect(deriveApiHost("https://app.wati.io/100024")).toBe("https://api.wati.io");
  expect(deriveApiHost(undefined)).toBe("");
});

test("parses a pasted profile", () => {
  const session = parseProfile(
    JSON.stringify({
      tenantId: "100024",
      email: "x@example.com",
      token: "t",
      tokenExpiresAt: 1796427609,
      frontEndUrl: "https://mt-dev-inbox.watiapp.io/100024",
    }),
  );
  expect(session.tenantId).toBe("100024");
  expect(session.host).toBe("https://mt-dev-inbox-server.watiapp.io");
  expect(session.expiresAt).toBe(1796427609000);
});

test("reads seconds, milliseconds and ISO times", () => {
  expect(toMs("1796425810")).toBe(1796425810000);
  expect(toMs(1796425810000)).toBe(1796425810000);
  expect(toMs("2026-12-04T22:00:00Z")).toBe(1796421600000);
  expect(toMs("")).toBe(undefined);
});

test("maps a conversation row", () => {
  const channel = toChannel({
    id: "c1",
    name: "Ana Duarte",
    text: "oi",
    lastMessageDate: "1796425810",
    unreadCount: 3,
    whatsappId: "+55 11 99999-0000",
    channelType: "whatsapp",
    ticket: { status: 3 },
  });
  expect(channel.id).toBe("c1");
  expect(channel.unread).toBe(3);
  expect(channel.status).toBe("pending");
  expect(channel.messages[0].text).toBe("oi");
});

test("maps message status and non-text types", () => {
  expect(toMessage({ id: "m1", text: "hi", status: 4 }).state).toBe("read");
  expect(toMessage({ id: "m2", text: "hi", status: 0 }).state).toBe("failed");
  expect(toMessage({ id: "m3", type: "image", status: 1 }).text).toBe("[图片]");
});

test("keeps a template payload", () => {
  const message = toMessage({
    id: "t1",
    template: { body: "Sua nota está pronta", buttons: [{ text: "Abrir" }] },
  });
  expect(message.text).toBe("Sua nota está pronta");
  expect(message.template?.buttons?.[0].text).toBe("Abrir");
});

test("strips a pasted tenant out of the host", () => {
  expect(normalizeHost("https://mt-dev-inbox-server.watiapp.io/100110")).toBe(
    "https://mt-dev-inbox-server.watiapp.io",
  );
  expect(normalizeHost("mt-dev-inbox-server.watiapp.io")).toBe(
    "https://mt-dev-inbox-server.watiapp.io",
  );
});

test("a host with the tenant does not double it", () => {
  const session = parseProfile(
    JSON.stringify({ tenantId: "100110", token: "t", frontEndUrl: "https://mt-dev-inbox.watiapp.io/100110" }),
    "https://mt-dev-inbox-server.watiapp.io/100110",
  );
  expect(session.host).toBe("https://mt-dev-inbox-server.watiapp.io");
});

test("maps the timeline's real field names", () => {
  const message = toMessage({
    id: "m1",
    text: "Outbound call",
    type: "call",
    owner: true,
    statusString: "READ",
    timestamp: "1796381958",
  });
  expect(message.mine).toBe(true);
  expect(message.state).toBe("read");
  expect(message.at).toBe(1796381958000);
});

test("falls back to the file name for media", () => {
  const message = toMessage({ id: "m2", type: "document", media: { fileName: "invoice.pdf" } });
  expect(message.text).toContain("invoice.pdf");
});
