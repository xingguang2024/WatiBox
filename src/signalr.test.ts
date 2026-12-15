// The protocol pieces we own: the hub URL, the 0x1E framing, and what each
// record from the hub means for the connection.
import { expect, test } from "nsh/test";
import { chatUrl, classifyFrame, splitFrames } from "./signalr";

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

test("a message carries its target and arguments", () => {
  expect(classifyFrame('{"type":1,"target":"sendTextMessage","arguments":[1,"a"]}')).toEqual({
    kind: "message",
    target: "sendTextMessage",
    args: [1, "a"],
  });
  expect(classifyFrame('{"type":1,"arguments":[]}')).toEqual({ kind: "other" });
  expect(classifyFrame("not json")).toEqual({ kind: "other" });
});

test("the handshake answer: {} is connected, an error is a refusal", () => {
  expect(classifyFrame("{}")).toEqual({ kind: "handshake" });
  expect(classifyFrame('{"type":3}')).toEqual({ kind: "handshake" });
  expect(classifyFrame('{"type":3,"error":"Unauthorized"}')).toEqual({
    kind: "close",
    error: "Unauthorized",
    allowReconnect: false,
  });
});

test("a close frame says whether to come back", () => {
  expect(classifyFrame('{"type":7}')).toEqual({ kind: "close", error: undefined, allowReconnect: true });
  expect(classifyFrame('{"type":7,"error":"Server restarting","allowReconnect":true}')).toEqual({
    kind: "close",
    error: "Server restarting",
    allowReconnect: true,
  });
  expect(classifyFrame('{"type":7,"error":"Forbidden","allowReconnect":false}')).toEqual({
    kind: "close",
    error: "Forbidden",
    allowReconnect: false,
  });
});

test("pings and anything else are told apart", () => {
  expect(classifyFrame('{"type":6}')).toEqual({ kind: "ping" });
  expect(classifyFrame('{"type":2}')).toEqual({ kind: "other" });
});
