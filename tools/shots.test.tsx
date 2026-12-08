// Renders the panel and writes PNGs, so the UI can be reviewed without opening
// a window on the machine:
//
//   nsh test tools/shots.test.tsx --target web
//
// A headless run cannot draw, so without `--target` these tests pass without
// writing anything. The wasm build needs llvm-ar:
//   PATH="/opt/homebrew/opt/llvm/bin:$PATH"
import { open, test } from "nsh/test";

interface Shooter {
  screenshot(path?: string | null): Promise<Uint8Array>;
}

async function shoot(app: Shooter, path: string): Promise<boolean> {
  try {
    await app.screenshot(path);
    return true;
  } catch {
    return false;
  }
}

test("panel — list and chat, light", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");

  if (!(await shoot(app, "docs/shots/list-light.png"))) return;

  // The platform chips: Instagram only.
  await app.press("id:channel-filter-instagram");
  await app.wait(150);
  await shoot(app, "docs/shots/list-channel-filter.png");
  await app.press("id:channel-filter-instagram");
  await app.wait(150);

  await app.press("Ana Duarte");
  await shoot(app, "docs/shots/chat-light.png");
});

test("panel — carousel template", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");

  if (!(await shoot(app, "docs/shots/list-light.png"))) return;

  await app.press("Josh Kim");
  await shoot(app, "docs/shots/chat-carousel.png");
});

test("panel — template picker", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");

  if (!(await shoot(app, "docs/shots/list-light.png"))) return;

  await app.press("Ana Duarte");
  await app.press("Template");
  await shoot(app, "docs/shots/template-picker.png");

  await app.press("Pedido enviado");
  await shoot(app, "docs/shots/template-fill.png");

  await app.press("Send a template");
  await shoot(app, "docs/shots/template-sent.png");
});

test("panel — template category filter", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");

  if (!(await shoot(app, "docs/shots/list-light.png"))) return;

  await app.press("Ana Duarte");
  await app.press("Template");
  await app.press("Marketing >> nth=0");
  await shoot(app, "docs/shots/template-filter.png");
});

test("panel — rail hover tooltip", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");

  if (!(await shoot(app, "docs/shots/list-light.png"))) return;

  await app.hover("JK >> nth=0");
  await app.wait(1200);
  await shoot(app, "docs/shots/rail-hover.png");
});

test("panel — settings sheet", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");

  if (!(await shoot(app, "docs/shots/list-light.png"))) return;

  await app.press("id:settings-button");
  await app.wait(150);
  await shoot(app, "docs/shots/settings-sheet.png");
});

test("panel — solved filter", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");

  if (!(await shoot(app, "docs/shots/list-light.png"))) return;

  await app.press("Resolved");
  await shoot(app, "docs/shots/list-filter-solved.png");
});

test("panel — inbox actions", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");

  if (!(await shoot(app, "docs/shots/list-light.png"))) return;

  await app.press("Josh Kim");
  await app.press("···");
  await shoot(app, "docs/shots/inbox-actions.png");
});

test("panel — contact sheet", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");

  if (!(await shoot(app, "docs/shots/list-light.png"))) return;

  await app.press("Josh Kim");
  await app.press("Josh Kim");
  await shoot(app, "docs/shots/contact-sheet.png");
});

test("panel — list and chat, dark", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("dark");

  if (!(await shoot(app, "docs/shots/list-dark.png"))) return;

  await app.press("Ana Duarte");
  await shoot(app, "docs/shots/chat-dark.png");
});

test("panel — search", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");
  await app.type("Search chats", "josh");
  await app.wait(200);
  await shoot(app, "docs/shots/search.png");
});

test("panel — saved replies", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");
  await app.press("Josh Kim");
  await app.wait(200);
  await app.press("Replies");
  await app.wait(250);
  await shoot(app, "docs/shots/replies.png");
});

test("panel — tags", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");
  await app.press("Josh Kim");
  await app.wait(200);
  await app.press("···");
  await app.wait(150);
  await app.type("Add a tag, press return", "vip");
  await app.keyboard.press("enter");
  await app.wait(200);
  await app.type("Add a tag, press return", "September");
  await app.keyboard.press("enter");
  await app.wait(200);
  await shoot(app, "docs/shots/tags.png");
});

test("panel — settings in Chinese", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");
  await app.press("id:settings-button");
  await app.wait(150);
  await app.press("id:language-select");
  await app.wait(150);
  await shoot(app, "docs/shots/settings-language.png");
  await app.press("简体中文");
  await app.wait(200);
  await shoot(app, "docs/shots/settings-zh.png");
});

test("panel — dark theme chosen in settings", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");
  await app.press("id:settings-button");
  await app.wait(150);
  await app.press("Dark");
  await app.wait(250);
  await shoot(app, "docs/shots/settings-dark.png");
});

test("panel — Arabic mirrors the layout", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");
  await app.press("id:settings-button");
  await app.wait(150);
  await app.press("id:language-select");
  await app.wait(150);
  await app.press("العربية");
  await app.wait(250);
  await shoot(app, "docs/shots/settings-ar.png");
});

test("panel — order and payment template", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");
  await app.press("Rodrigo Salas");
  await app.wait(300);
  await shoot(app, "docs/shots/template-order.png");
});

test("panel — catalog template", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");
  await app.press("Meera Nair");
  await app.wait(300);
  await shoot(app, "docs/shots/template-catalog.png");
});

test("panel — limited time offer", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");
  await app.press("Ana Duarte");
  await app.wait(300);
  await shoot(app, "docs/shots/template-offer.png");
});

test("panel — photo in the lightbox", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });
  await app.setColorScheme("light");
  await app.press("Resolved");
  await app.wait(150);
  await app.press("Diego Fuentes");
  await app.wait(300);
  await shoot(app, "docs/shots/chat-photo.png");
  await app.press("id:image-bubble");
  await app.wait(200);
  await shoot(app, "docs/shots/lightbox.png");
});
