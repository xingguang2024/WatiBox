// `nsh test` opens the app headless: the panel's channel list and the chat it
// opens into. UI text comes from src/demo.ts.
import { expect, open, test } from "nsh/test";

test("lists channels and opens a conversation", async () => {
  const app = await open("./App.tsx");

  expect(app.texts()).toContain("Ana Duarte");
  expect(app.texts()).toContain("Josh Kim");

  await app.press("Ana Duarte");

  expect(app.texts()).toContain("Consegue mandar a nota fiscal?");
  expect(app.texts()).toContain("Preciso dela até amanhã de manhã, por favor 🙏");
});
