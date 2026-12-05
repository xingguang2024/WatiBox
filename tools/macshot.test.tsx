// Draws the panel on the real macOS host so the window shape (transparent
// window + rounded card + vibrancy) can be checked. Writes to docs/shots/mac-*.
//
//   nsh test tools/macshot.test.tsx --target macos
//
// A headless run cannot draw, so without `--target` this test passes silently.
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

test("macOS window shape", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });
  await app.setColorScheme("light");

  if (!(await shoot(app, "docs/shots/mac-list.png"))) return;

  await app.press("Ana Duarte");
  await shoot(app, "docs/shots/mac-chat.png");
});
