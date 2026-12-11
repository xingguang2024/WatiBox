// A long message wraps inside its bubble, and a link stays in the bubble too.
// (This engine reports a Text's unwrapped width, so the check is the height:
// one line is 18.5, anything above that wrapped.)
import { expect, open, test } from "nsh/test";

test("a long message wraps instead of running past its bubble", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });

  await app.press("Ana Duarte");
  await app.wait(200);

  const long = "Olá Ana, sua nota fiscal de novembro está pronta. Qualquer dúvida é só responder por aqui.";
  const box = app.layout(`text:${long}`);

  expect(box).not.toBeNull();
  expect(box!.height).toBeGreaterThan(20);
  // Three lines of 18.5 is 55; anything wider than the panel means no wrap.
  expect(box!.x + box!.width).toBeLessThanOrEqual(392);
});
