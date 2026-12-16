// The mapping layer is pure, so it is worth pinning: field shapes here come
// from an internal API that has no compatibility promise (docs/api-map.md).
import { expect, test } from "nsh/test";
import { moreHistory, parseLocation, toChannel, toMessage, toMs } from "./live";
import { linkify, whatsappLinks } from "./format";
import * as api from "./api";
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
  // A millisecond timestamp from before 2001 is not seconds (that read landed
  // in the year 33,000); 1e11 keeps the two readings apart.
  expect(toMs(951782400000)).toBe(951782400000);
  expect(toMs(951782400)).toBe(951782400000);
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
  expect(toMessage({ id: "m3", type: "image", status: 1 }).text).toBe("Photo");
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

test("maps contacts, locations, deleted and unsupported rows", () => {
  const contacts = toMessage({
    id: "c1",
    type: "contacts",
    contacts: [{ name: { formatted_name: "Marta Reis" }, phones: [{ phone: "+351 21 555 0192" }] }, { name: { first_name: "Pedro", last_name: "Alves" }, phones: [{ phone: "+351 91 555 0117" }] }],
  });
  expect(contacts.contacts?.[0].name).toBe("Marta Reis");
  expect(contacts.contacts?.[0].phones).toEqual(["+351 21 555 0192"]);
  expect(contacts.contacts?.[1].name).toBe("Pedro Alves");
  expect(contacts.notice).toBeUndefined();

  // The timeline forwards only the maps URL: the coordinates come out of it.
  const fromUrl = toMessage({ id: "l1", type: "location", text: "https://www.google.com/maps/search/38.7223,-9.1393" });
  expect(fromUrl.location?.latitude).toBe(38.7223);
  expect(fromUrl.location?.longitude).toBe(-9.1393);
  expect(fromUrl.location?.address).toBeUndefined();
  const named = toMessage({ id: "l2", type: "location", text: "Lisbon office", location: { latitude: 38.7, longitude: -9.1 } });
  expect(named.location).toEqual({ latitude: 38.7, longitude: -9.1, address: "Lisbon office" });
  expect(toMessage({ id: "l3", type: "location", text: "see you at 10,20" }).location).toBeUndefined();
  expect(toMessage({ id: "l4", text: "see you at 10,20" }).location).toBeUndefined();

  expect(toMessage({ id: "d1", type: "deleted" }).notice).toBe("deleted");
  expect(toMessage({ id: "d2", text: "x", isDeleted: true }).notice).toBe("deleted");
  expect(toMessage({ id: "d3", type: "deleted" }).text).toBe("This message was deleted");
  expect(toMessage({ id: "u1", type: "call", text: "Outbound call" }).notice).toBe("unsupported");
  expect(toMessage({ id: "u2", type: "ig_story_mention" }).notice).toBe("unsupported");
  expect(toMessage({ id: "u3", type: "something_new" }).notice).toBe("unsupported");
  expect(toMessage({ id: "u4", type: "something_new", text: "A poll?" }).notice).toBeUndefined();
  expect(toMessage({ id: "u5", type: "button", text: "Body text" }).notice).toBeUndefined();
});

test("reads coordinates only out of a plausible pair", () => {
  expect(parseLocation("https://www.google.com/maps/search/38.7223,-9.1393")).toEqual({ latitude: 38.7223, longitude: -9.1393 });
  expect(parseLocation("https://www.google.com/maps/search/?api=1&query=38.7223%2C-9.1393")).toEqual({ latitude: 38.7223, longitude: -9.1393 });
  expect(parseLocation("https://maps.google.com/?q=Paris&zoom=15,2")).toBeUndefined();
  expect(parseLocation("Call 555,1234")).toBeUndefined();
  expect(parseLocation("no numbers here")).toBeUndefined();
  // A bare pair is a place; a sentence with a pair in it is not.
  expect(parseLocation("38.7223, -9.1393")).toEqual({ latitude: 38.7223, longitude: -9.1393 });
  expect(parseLocation("see you at 10,20")).toBeUndefined();
  // Out of range is not a place either.
  expect(parseLocation("999,999")).toBeUndefined();
});

test("maps everyone's reactions and tells ours from the rest", () => {
  const reactions = [
    { emoji: "👍", from: "5511999990000", isOwner: false, time: "1796381958" },
    { emoji: "❤️", from: "Me@Wati.io", isOwner: true, time: "1796381958" },
    { emoji: "", from: "x@wati.io", isOwner: true, time: "1796381958" },
  ];
  const anonymous = toMessage({ id: "r1", text: "hi", reactions });
  expect(anonymous.reactions?.map((r) => r.emoji)).toEqual(["👍", "❤️"]);
  expect(anonymous.reactions?.[0].operator).toBe(false);
  expect(anonymous.reactions?.[0].mine).toBe(false);
  expect(anonymous.reaction).toBeUndefined();

  api.setSession({ host: "https://api.wati.io", tenantId: "1", token: "t", email: "me@wati.io", savedAt: 0 });
  try {
    const mine = toMessage({ id: "r2", text: "hi", reactions });
    expect(mine.reactions?.[1].mine).toBe(true);
    expect(mine.reaction).toBe("❤️");
  } finally {
    api.setSession(null);
  }
});

test("maps what a reply answers", () => {
  const reply = toMessage({
    id: "q1",
    text: "Perfect",
    owner: false,
    replySourceMessage: { text: "We do — you can route", owner: true, operatorName: "Ravi Patel", type: "text" },
  });
  expect(reply.quoted).toEqual({ author: "Ravi Patel", text: "We do — you can route", mine: true });
  expect(toMessage({ id: "q2", text: "ok", replySourceMessage: { type: "deleted" } }).quoted?.text).toBe("This message was deleted");
  expect(toMessage({ id: "q3", text: "ok", replySourceMessage: { type: "image" } }).quoted?.text).toBe("Photo");
  expect(toMessage({ id: "q4", text: "ok" }).quoted).toBeUndefined();
});

test("maps a template event in the timeline's wire shape", () => {
  const message = toMessage({
    id: "b1",
    eventType: "broadcastMessage",
    finalText: "Hi Ana",
    statusString: "SENT",
    timestamp: "1796381958",
    limitedTimeOfferExpirationTime: "2026-12-12T00:00:00Z",
    template: {
      elementName: "upsell",
      header: { type: 2, link: "https://cdn.example/x.png" },
      body: "Hi Ana",
      footer: "Clare",
      buttons: [
        { type: "quick_reply", parameter: { text: "Falar com o time" } },
        { type: "call", parameter: { text: "Ligar", phoneNumber: "+55 11 9999" } },
        { type: "copy_offer_code", parameter: { text: "Copiar cupom", copyOfferCode: "CLARE12" } },
        { type: "flow", parameter: { text: "Pagar", flowId: "flow-1" } },
      ],
      carouselCards: [
        { header: { type: 1, text: "Look 01" }, body: "Linen, sand", buttons: [{ type: "url", parameter: { text: "Open", url: "https://wati.io" } }] },
      ],
    },
  });

  // Always ours, with the rendered copy, like the web inbox draws it.
  expect(message.mine).toBe(true);
  expect(message.text).toBe("Hi Ana");
  expect(message.state).toBe("sent");
  expect(message.template?.name).toBe("upsell");
  expect(message.template?.header?.typeString).toBe("image");
  expect(message.template?.buttons?.map((b) => b.subType)).toEqual(["quick_reply", "call", "copy_offer_code", "flow"]);
  expect(message.template?.buttons?.[1].phoneNumber).toBe("+55 11 9999");
  expect(message.template?.buttons?.[2].code).toBe("CLARE12");
  expect(message.template?.buttons?.[3].flowId).toBe("flow-1");
  expect(message.template?.carouselCards?.[0].title).toBe("Look 01");
  expect(message.template?.carouselCards?.[0].body).toBe("Linen, sand");
  expect(message.template?.carouselCards?.[0].buttons?.[0].url).toBe("https://wati.io");
  expect(message.template?.limitedTimeOffer?.expiresAt).toBe(Date.parse("2026-12-12T00:00:00Z"));

  const offered = toMessage({
    id: "b2",
    eventType: "broadcastMessage",
    template: { body: "x", limitedTimeOffer: { text: "12% off", hasExpiration: true, expirationTime: "2026-12-13T08:00:00Z" } },
  });
  expect(offered.template?.limitedTimeOffer).toEqual({ text: "12% off", expiresAt: Date.parse("2026-12-13T08:00:00Z") });
  // An unset .NET DateTime (year 1) is not an expiry.
  expect(toMessage({ id: "b3", template: { body: "x" }, limitedTimeOfferExpirationTime: "0001-01-01T00:00:00" }).template?.limitedTimeOffer).toBeUndefined();
});

test("reads the media handle, the header link and the offer's end", () => {
  const named = toMessage({ id: "d1", type: "document", data: "/invoice.pdf", media: { size: 12 } });
  expect(named.file?.name).toBe("invoice.pdf");
  expect(named.file?.fileName).toBe("invoice.pdf");
  const pictured = toMessage({ id: "i1", type: "image", data: "https://cdn.example/pic.jpg" });
  expect(pictured.image?.uri).toBe("https://cdn.example/pic.jpg");
  expect(pictured.image?.fileName).toBeUndefined();

  const header = toMessage({
    id: "b1",
    eventType: "broadcastMessage",
    mediaHeaderLink: "https://cdn.example/header.png",
    template: { body: "x", header: { type: 2, mediaFromPC: "header.png" } },
  });
  expect(header.template?.header?.link).toBe("https://cdn.example/header.png");
  // Without a resolved link the header's own name is what the file endpoints take.
  const unnamed = toMessage({ id: "b2", eventType: "broadcastMessage", template: { body: "x", header: { type: 2, mediaFromPC: "header.png" } } });
  expect(unnamed.template?.header?.link).toBeUndefined();
  expect(unnamed.template?.header?.fileName).toBe("header.png");
  expect(unnamed.template?.header?.typeString).toBe("image");
  // `hasExpiration: false` is an offer with no end; a custom one is the event's.
  const endless = toMessage({ id: "b3", template: { body: "x", limitedTimeOffer: { text: "x", hasExpiration: false, expirationTime: "2026-12-13T08:00:00Z" } } });
  expect(endless.template?.limitedTimeOffer).toEqual({ text: "x", expiresAt: undefined });
  const custom = toMessage({
    id: "b4",
    template: { body: "x", limitedTimeOffer: { text: "x", expirationTime: "2026-12-13T08:00:00Z" } },
    limitedTimeOfferIsCustom: true,
    limitedTimeOfferExpirationTime: "2026-12-20T08:00:00Z",
  });
  expect(custom.template?.limitedTimeOffer?.expiresAt).toBe(Date.parse("2026-12-20T08:00:00Z"));
});

test("ticket events and private notes are system rows, not messages", () => {
  const event = toMessage({ id: "t1", eventType: "ticket", eventDescription: "Ticket assigned to Ravi Patel", created: "1796381958" });
  expect(event.kind).toBe("event");
  expect(event.text).toBe("Ticket assigned to Ravi Patel");
  expect(event.mine).toBe(false);
  const note = toMessage({
    id: "n1",
    eventType: "privateNote",
    text: "Ping @op:42 about the discount",
    displayText: "Ping @Ravi about the discount",
    authorName: "Ana Duarte",
    created: "1796381958",
  });
  expect(note.kind).toBe("note");
  expect(note.text).toBe("Ping @Ravi about the discount");
  expect(note.author).toBe("Ana Duarte");

  // Text keeps a row the panel cannot draw readable; nothing to show is "unsupported".
  expect(toMessage({ id: "r1", type: "rcs_broadcast", text: "Your code is 1234" }).notice).toBeUndefined();
  expect(toMessage({ id: "o1", type: "order" }).notice).toBe("unsupported");
  expect(toMessage({ id: "l5", type: "location", text: "https://maps.google.com/?q=38.7223%2C-9.1393" }).location).toEqual({ latitude: 38.7223, longitude: -9.1393 });
  expect(toMessage({ id: "l6", type: "location", text: "38.7223,-9.1393" }).location).toEqual({ latitude: 38.7223, longitude: -9.1393 });
});

test("the server's own flag decides whether there is more history", () => {
  // A page capped below what was asked must still page: guessing from the count
  // made a thread with a long history look like it only had today.
  expect(moreHistory({ hasNextPage: true }, 12)).toBe(true);
  expect(moreHistory({ hasNextPage: false }, 40)).toBe(false);
  // Only an API that says nothing falls back to "did this page bring anything".
  expect(moreHistory({}, 12)).toBe(true);
  expect(moreHistory(undefined, 0)).toBe(false);
});

test("a link in a message becomes a segment of its own", () => {
  expect(linkify("Veja https://wati.io/precos quando puder")).toEqual([
    { text: "Veja " },
    { text: "https://wati.io/precos", url: "https://wati.io/precos" },
    { text: " quando puder" },
  ]);
  // A bare domain and a www. address are links too, and punctuation stays out.
  expect(linkify("wati.io/precos.")).toEqual([
    { text: "wati.io/precos", url: "https://wati.io/precos" },
    { text: "." },
  ]);
  expect(linkify("sem link aqui")).toEqual([{ text: "sem link aqui" }]);
});

test("e-mail addresses and phone numbers are links too", () => {
  expect(linkify("Escreva para ajuda@wati.io ou ligue +55 11 99812-4471.")).toEqual([
    { text: "Escreva para " },
    { text: "ajuda@wati.io", url: "mailto:ajuda@wati.io" },
    { text: " ou ligue " },
    { text: "+55 11 99812-4471", url: "tel:+5511998124471" },
    { text: "." },
  ]);
  expect(linkify("Ligue (11) 99812-4471 agora")).toEqual([
    { text: "Ligue " },
    { text: "(11) 99812-4471", url: "tel:11998124471" },
    { text: " agora" },
  ]);
  // Dates, times and prices are not phone numbers.
  expect(linkify("12/11/2026 · 2026-12-11 · 17:37 · 9,680.20")).toEqual([
    { text: "12/11/2026 · 2026-12-11 · 17:37 · 9,680.20" },
  ]);
});

test("a template keeps its markup and its links in order", () => {
  expect(whatsappLinks("Olá *Ana*, veja https://wati.io/precos e ligue +1 415 555 0100")).toEqual([
    { text: "Olá " },
    { text: "Ana", bold: true },
    { text: ", veja " },
    { text: "https://wati.io/precos", url: "https://wati.io/precos" },
    { text: " e ligue " },
    { text: "+1 415 555 0100", url: "tel:+14155550100" },
  ]);
});

// Shapes from a real live thread (2026-12-11): `type` is a number on ticket
// events, the media handle is `data/images/…`, and the page cursor is null.
test("a ticket event with a numeric type does not break the page", () => {
  const row = {
    id: "6b1b958b1b364b80079c0265",
    eventType: "ticket",
    type: 1,
    timestamp: "1796976323",
    owner: false,
  } as never;

  const message = toMessage(row);
  expect(message.kind === "event" || message.kind === "note" || message.kind === "text").toBe(true);
});

test("a picture's handle is the server's data path, not its display name", () => {
  const row = {
    id: "m1",
    eventType: "message",
    type: "image",
    data: "data/images/3d223ca9-4009-4caf-8c47-f70410b1e791.jpg",
    timestamp: 1796976323,
    owner: false,
  } as never;

  const message = toMessage(row);
  expect(message.image?.fileName).toBe("data/images/3d223ca9-4009-4caf-8c47-f70410b1e791.jpg");
});

test("a data path with a leading slash loses it, as the download endpoint wants", () => {
  const row = {
    id: "m2",
    eventType: "message",
    type: "audio",
    data: "/data/audios/9b7efdda.opus",
    timestamp: 1796976323,
    owner: false,
  } as never;

  expect(toMessage(row).voice?.fileName).toBe("data/audios/9b7efdda.opus");
});
