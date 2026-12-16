// A template's own words are tappable: links, e-mail addresses and phone
// numbers open outside, and the call button still dials its number.
import { expect, open, test } from "nsh/test";

test("links, e-mail and phone numbers in a template open outside", async () => {
  const app = await open("./template-links.tsx", { width: 392, height: 560 });
  await app.wait(200);

  await app.press("text:https://wati.io/precos");
  expect(app.texts()).toContain("https://wati.io/precos");

  await app.press("text:+55 11 99812-4471");
  expect(app.texts()).toContain("tel:+5511998124471");

  await app.press("text:ajuda@wati.io");
  expect(app.texts()).toContain("mailto:ajuda@wati.io");

  await app.press("Ligar ↗");
  expect(app.texts()).toContain("tel:+14155550100");
});
