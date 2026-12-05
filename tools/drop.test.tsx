// Dropping a file into the chat sends it. The engine reads `file:` URLs, so
// this needs no picker and no window:
//   printf … > /tmp/wati-drop-test.pdf
import { expect, open, test } from "nsh/test";

test("a dropped file becomes a message", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560, platform: "web" });

  await app.press("Josh Kim");
  await app.dropFiles("id:chat-drop", ["file:///tmp/wati-drop-test.pdf"]);
  await app.wait(300);

  expect(app.texts()).toContain("wati-drop-test.pdf");
  expect(app.texts()).toContain("69 B");
});
