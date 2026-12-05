// The protocol pieces we own: the hub URL and the 0x1E framing.
import { expect, test } from "nsh/test";
import { chatUrl, splitFrames } from "./signalr";

test("builds the hub URL the web client uses", () => {
  const url = chatUrl(
    { host: "https://mt-dev-inbox-server.watiapp.io", tenantId: "100110", token: "a b" },
    "abc",
  );
  expect(url).toBe(
    "wss://mt-dev-inbox-server.watiapp.io/100110/chat?sessionId=abc&clientType=web&access_token=a%20b",
  );
});

test("splits records and keeps an incomplete tail", () => {
  const first = splitFrames('{"type":1}\u001e{"type":2', "");
  expect(first.frames).toEqual(['{"type":1}']);
  expect(first.rest).toBe('{"type":2');

  const second = splitFrames('}\u001e', first.rest);
  expect(second.frames).toEqual(['{"type":2}']);
  expect(second.rest).toBe("");
});

test("ignores empty records", () => {
  expect(splitFrames("\u001e\u001e", "").frames).toEqual([]);
});
