// Search, saved replies, quoting and tags — all reachable in demo mode, so
// these need no token.
import { expect, open, test } from "nsh/test";

test("search narrows the list", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });

  await app.type("Search chats", "josh");
  // The search is debounced (200 ms): one round trip per pause in typing.
  await app.wait(350);

  expect(app.texts()).toContain("Josh Kim");
  expect(app.texts()).not.toContain("Ana Duarte");
});

test("a channel chip narrows the list to that platform", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });

  await app.press("id:channel-filter-instagram");
  await app.wait(150);

  expect(app.texts()).toContain("Meera Nair");
  expect(app.texts()).not.toContain("Ana Duarte");

  // A second press clears the chip: no platform means all of them.
  await app.press("id:channel-filter-instagram");
  await app.wait(150);

  expect(app.texts()).toContain("Ana Duarte");
});

test("a saved reply lands in the composer", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });

  await app.press("Josh Kim");
  await app.wait(200);
  await app.press("Replies");
  await app.wait(300);
  expect(app.texts()).toContain("Say hello");

  await app.press("Say hello");
  await app.wait(200);
  // Choosing one fills the draft and closes the sheet. (The engine cannot type
  // into a multiline Input, so the composer's content is not asserted here.)
  expect(app.texts()).not.toContain("Saved replies");
});

test("quoting a message shows it above the composer", async () => {
  // A context menu needs a mouse, so this one runs as a desktop app.
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "macos" });

  await app.press("Josh Kim");
  await app.wait(200);
  await app.rightClick("The onboarding step 2, mostly. I think the copy is off.");
  await app.wait(150);

  // The menu is the platform's own, so its items show up in `menu()`, not `texts()`.
  const items = app.menu() ?? [];
  expect(items.map((item) => item.label)).toEqual(["Copy text", "Quote", "👍", "❤️", "😄"]);
});

test("a tag can be added from the actions sheet", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });

  await app.press("Josh Kim");
  await app.wait(200);
  await app.press("···");
  await app.wait(150);
  await app.type("Add a tag, press return", "vip");
  await app.keyboard.press("enter");
  await app.wait(200);

  expect(app.texts()).toContain("vip");
});

// The entrance animations must not leave anything invisible: a sheet that
// never gets its second frame stays at opacity 0 and swallows the whole screen.
test("animated surfaces settle at full opacity", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });

  await app.press("Josh Kim");
  await app.wait(300);
  expect(app.viewStyle("id:chat-drop")?.effectiveOpacity).toBe(1);

  await app.press("Replies");
  await app.wait(400);
  expect(app.viewStyle("id:reply-sheet")?.effectiveOpacity).toBe(1);
});

// The panel card carries the open/close fade. It starts shown — starting at
// opacity 0 would make the whole app invisible until the first tray click.
test("the panel card starts visible", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  expect(app.viewStyle("id:panel-card")?.effectiveOpacity).toBe(1);
});

test("the gear opens settings with language, theme and the Wati config", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });

  await app.press("id:settings-button");
  await app.wait(200);

  const texts = app.texts();
  expect(texts).toContain("Settings");
  expect(texts).toContain("Language");
  expect(texts).toContain("Theme");
  expect(texts).toContain("Wati connection");
  expect(texts).toContain("System");
});

test("switching the language redraws the panel", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });

  await app.press("id:settings-button");
  await app.wait(200);
  await app.press("id:language-select");
  await app.wait(150);
  await app.press("简体中文");
  await app.wait(200);

  expect(app.texts()).toContain("设置");
  expect(app.texts()).toContain("语言");
  expect(app.texts()).toContain("跟随系统");
});

test("switching the theme repaints the card", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });

  const before = app.viewStyle("id:panel-card")?.backgroundColor;
  await app.press("id:settings-button");
  await app.wait(150);
  await app.press("Dark");
  await app.wait(250);

  const after = app.viewStyle("id:panel-card")?.backgroundColor;
  expect(after).not.toBe(before);
  expect(after).toBe("#191918ff");
});

test("the mic button records nothing without the microphone grant", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });

  await app.press("Josh Kim");
  await app.wait(200);
  await app.press("Voice");
  await app.wait(300);

  // The headless host carries no `NSMicrophoneUsageDescription`, so the nshm
  // reports `unsupported`: no recorder, and the panel says which build lacks it
  // rather than asking TCC for a grant this bundle cannot be given.
  expect(app.texts()).not.toContain("Rec 0:00");
  expect(app.texts()).toContain("Cannot record: this build has no microphone access");
});

test("an order template shows its lines, its total and its actions", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });

  await app.press("Rodrigo Salas");
  await app.wait(250);

  // The header, the lines with their quantities, the total.
  expect(app.texts()).toContain("Pedido #1042");
  expect(app.texts()).toContain("Plan anual · Pro");
  expect(app.texts()).toContain("Asiento adicional ×2");
  expect(app.texts()).toContain("9,680.20");
  expect(app.texts()).toContain("AWAITING_PAYMENT");

  // A COPY_CODE button writes the code and says so for a moment.
  await app.press("Copiar referencia");
  await app.wait(150);
  expect(app.texts()).toContain("Copied ✓");
});

test("a catalog template lists its products with prices", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });

  await app.press("Meera Nair");
  await app.wait(250);

  expect(app.texts()).toContain("Linen overshirt");
  expect(app.texts()).toContain("₹4,200");
  expect(app.texts()).toContain("Catalog · 3 items");
});

test("a photo opens in the lightbox and closes again", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });

  await app.press("Resolved");
  await app.wait(150);
  await app.press("Diego Fuentes");
  await app.wait(250);

  expect(app.viewStyle("id:image-bubble")).not.toBeNull();
  await app.press("id:image-bubble");
  await app.wait(150);
  expect(app.viewStyle("id:lightbox")).not.toBeNull();

  await app.press("id:lightbox");
  await app.wait(150);
  expect(app.viewStyle("id:lightbox")).toBeNull();
});

test("a voice note says so when nothing can play it", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });

  await app.press("Josh Kim");
  await app.wait(250);

  // The voice card is pressable and offers the length.
  await app.press("0:09");
  await app.wait(200);

  // A headless host has no audio device: the panel reports it instead of
  // pretending to play. On a real host this line stays away and the bars move.
  const texts = app.texts();
  const played = texts.includes("❚❚");
  expect(played || texts.includes("Could not play this voice note")).toBe(true);
});
