// The rows the web inbox draws that this panel used to fall back to text:
// contacts, a location, a reply with its context, everyone's reactions, a
// deleted and an unsupported row, a ticket event and a private note, and the
// template parts (an image header, a call button, a copy-offer button, carousel
// bodies, a limited-time offer). All of it is demo data in the Visitor thread,
// so no token is needed.
import { expect, open, test } from "nsh/test";

type App = Awaited<ReturnType<typeof open>>;

async function visitorThread(): Promise<App> {
  const app = await open("../App.tsx", { width: 392, height: 560 });
  await app.type("Search chats", "visitor");
  await app.wait(150);
  await app.press("Visitor · #4021");
  await app.wait(300);
  return app;
}

/** The thread opens at its end; earlier rows come up a pull at a time. */
async function scrollUntil(app: App, wanted: string): Promise<boolean> {
  for (let i = 0; i < 10; i++) {
    if (app.texts().includes(wanted)) return true;
    try {
      await app.scroll("id:chat-body", -200);
    } catch {
      break;
    }
    await app.wait(150);
  }
  return app.texts().includes(wanted);
}

test("a deleted row and an unsupported row say so", async () => {
  const app = await visitorThread();
  expect(app.texts()).toContain("This message was deleted");
  expect(app.texts()).toContain("This message type isn't supported here yet");
  // One notice bubble each: the deleted row and the call.
  expect(app.count("id:notice-bubble")).toBe(2);
});

test("everyone's reactions show on the message", async () => {
  const app = await visitorThread();
  expect(app.count("id:reactions")).toBe(1);
  expect(app.texts()).toContain("❤️");
  expect(app.texts()).toContain("👍");
});

test("a reply shows the message it answers and who wrote it", async () => {
  const app = await visitorThread();
  // Ours quoting the customer's question, and the customer's reply quoting ours.
  expect(app.count("id:quoted-block")).toBe(2);
  expect(app.texts()).toContain("Ravi Patel");
  expect(app.texts()).toContain("We do — you can route each number to its own team.");
});

test("shared contacts render as a card", async () => {
  const app = await visitorThread();
  expect(app.viewStyle("id:contacts-card")).not.toBeNull();
  expect(app.texts()).toContain("Marta Reis");
  expect(app.texts()).toContain("+351 21 555 0192");
  expect(app.texts()).toContain("Pedro Alves");
});

test("a location shows where it is and offers a map", async () => {
  const app = await visitorThread();
  expect(app.viewStyle("id:location-card")).not.toBeNull();
  expect(app.texts()).toContain("Rua da Prata 80, Lisbon");
  expect(app.texts()).toContain("38.7223, -9.1393");
  expect(app.viewStyle("id:location-open")).not.toBeNull();
});

test("a ticket event and a private note sit apart from the messages", async () => {
  const app = await visitorThread();
  expect(await scrollUntil(app, "Ravi Patel assigned the conversation to themselves")).toBe(true);
  expect(app.viewStyle("id:event-line")).not.toBeNull();
  expect(app.viewStyle("id:note-card")).not.toBeNull();
  expect(app.texts()).toContain("Internal note · Ravi Patel");
  expect(app.texts()).toContain("Can you confirm the Growth discount before I reply?");
});

test("a template shows an image header, a call button and copies a code", async () => {
  const app = await visitorThread();
  expect(await scrollUntil(app, "Call support ↗")).toBe(true);
  await app.press("Copy welcome code");
  await app.wait(150);
  expect(app.texts()).toContain("Copied ✓");
  expect(app.clipboard()).toBe("WELCOME10");
});

test("a carousel shows each card's body and the limited-time offer", async () => {
  const app = await visitorThread();
  expect(await scrollUntil(app, "Choose Growth")).toBe(true);
  expect(app.texts()).toContain("3 numbers · 10 agents");
  expect(await scrollUntil(app, "20% off the first year")).toBe(true);
});

test("a carousel steps through its cards with the arrows", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });
  await app.type("Search chats", "josh");
  await app.wait(350);
  await app.press("Josh Kim");
  await app.wait(300);

  expect(app.count("id:template-carousel-right")).toBe(1);
  expect(app.count("id:template-carousel-left")).toBe(0);

  await app.press("id:template-carousel-right");
  await app.waitFor("id:template-carousel-left");
  expect(app.count("id:template-carousel-left")).toBe(1);
  expect(app.count("id:template-carousel-right")).toBe(0);

  await app.press("id:template-carousel-left");
  await app.waitFor("id:template-carousel-right");
  expect(app.count("id:template-carousel-right")).toBe(1);
  expect(app.count("id:template-carousel-left")).toBe(0);
});
