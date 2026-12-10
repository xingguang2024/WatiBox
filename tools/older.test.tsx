// Scrolling up into a thread asks for the page above it, and what was on screen
// stays where it was. Demo threads have no history behind them, so this checks
// the guard and the row; the live path is the same function.
import { expect, open, test } from "nsh/test";

test("scrolling a thread up asks for the page above it", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });

  await app.press("Ana Duarte");
  await app.wait(200);
  const before = await app.texts();

  // The way a person does it: keep pulling up. At the very top the step is
  // refused, which is where the loop stops.
  for (let i = 0; i < 6; i++) {
    try {
      await app.scroll("id:chat-body", -240);
    } catch {
      break;
    }
    await app.wait(120);
  }
  await app.wait(200);

  const after = await app.texts();
  // The page arrived above: more on screen than there was, and one of the
  // pages' lines is in view (`texts()` reports what is on screen, not the model).
  expect(after.length).toBeGreaterThan(before.length);
  const pages = ["Claro, pode mandar por aqui.", "Já resolvi, obrigado!", "Qualquer coisa estou por aqui."];
  expect(pages.some((line) => after.includes(line))).toBe(true);
});
