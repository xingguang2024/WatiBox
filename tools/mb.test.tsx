// Keeps the app open for a moment so the menu-bar faces can be inspected
// (or screenshotted) while they exist:
//   nsh test tools/mb.test.tsx --target macos
import { open, test } from "nsh/test";

test("menu bar faces stay up", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });
  await app.wait(12000);
});
