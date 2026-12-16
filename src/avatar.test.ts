import { expect, test } from "nsh/test";
import { avatarState, clearAvatars, whenAvatar } from "./avatar";
import { toChannel } from "./live";

test("a picture is pending until it lands, then loaded; a failure stays failed", () => {
  clearAvatars();
  expect(avatarState("https://cdn/x.png")).toBe("pending");
  whenAvatar("https://cdn/x.png", true);
  expect(avatarState("https://cdn/x.png")).toBe("loaded");

  whenAvatar("https://cdn/y.png", false);
  expect(avatarState("https://cdn/y.png")).toBe("failed");

  // Idempotent: a late duplicate callback changes nothing.
  whenAvatar("https://cdn/x.png", true);
  expect(avatarState("https://cdn/x.png")).toBe("loaded");

  clearAvatars();
  expect(avatarState("https://cdn/x.png")).toBe("pending");
});

test("the row's avatar becomes the channel's picture URL", () => {
  expect(
    toChannel({ id: "c1", name: "Ana", avatar: "https://cdn/p.png" }).avatarUrl,
  ).toBe("https://cdn/p.png");
  // A server path is a file name: it downloads through the media cache.
  const file = toChannel({ id: "c1", name: "Ana", avatar: "data/images/abc_123.jpg" });
  expect(file.avatarUrl).toBeUndefined();
  expect(file.avatarFile).toBe("data/images/abc_123.jpg");
  expect(toChannel({ id: "c1", name: "Ana" }).avatarUrl).toBeUndefined();
  // Some payloads carry it as avatarUrl (Message.avatarUrl).
  expect(
    toChannel({ id: "c1", name: "Ana", avatarUrl: "https://cdn/q.png" }).avatarUrl,
  ).toBe("https://cdn/q.png");
});
