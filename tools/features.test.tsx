// Search, saved replies, quoting and tags — all reachable in demo mode, so
// these need no token.
import { expect, open, test } from "nsh/test";

test("search narrows the list", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });

  await app.type("搜索会话", "josh");
  await app.wait(150);

  expect(app.texts()).toContain("Josh Kim");
  expect(app.texts()).not.toContain("Ana Duarte");
});

test("a saved reply lands in the composer", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });

  await app.press("Josh Kim");
  await app.wait(200);
  await app.press("快捷");
  await app.wait(300);
  expect(app.texts()).toContain("打招呼");

  await app.press("打招呼");
  await app.wait(200);
  // Choosing one fills the draft and closes the sheet. (The engine cannot type
  // into a multiline Input, so the composer's content is not asserted here.)
  expect(app.texts()).not.toContain("快捷回复");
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
  expect(items.map((item) => item.label)).toEqual(["引用", "👍", "❤️", "😄"]);
});

test("a tag can be added from the actions sheet", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });

  await app.press("Josh Kim");
  await app.wait(200);
  await app.press("···");
  await app.wait(150);
  await app.type("加标签，回车确认", "vip");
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

  await app.press("快捷");
  await app.wait(400);
  expect(app.viewStyle("id:reply-sheet")?.effectiveOpacity).toBe(1);
});

// The panel card carries the open/close fade. It starts shown — starting at
// opacity 0 would make the whole app invisible until the first tray click.
test("the panel card starts visible", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  expect(app.viewStyle("id:panel-card")?.effectiveOpacity).toBe(1);
});
