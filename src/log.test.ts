import { expect, test } from "nsh/test";
import { log, messageOf } from "./log";

test("keeps the last lines and formats an error", () => {
  log.clear();
  const seen: string[] = [];
  log.listen((entry) => seen.push(entry.message));
  log.info("api", "one");
  log.warn("api", "two");
  log.error("session", "boom", new Error("nope"));
  log.listen(null);

  expect(log.tail().length).toBe(3);
  expect(log.tail().at(-1)?.detail).toContain("nope");
  expect(seen).toEqual(["one", "two", "boom"]);
  expect(log.dump()).toContain("session: boom");

  log.clear();
  expect(log.tail().length).toBe(0);
});

test("reads a message out of whatever was thrown", () => {
  expect(messageOf(new Error("x"))).toBe("x");
  expect(messageOf("plain")).toBe("plain");
  expect(messageOf({ code: 7 })).toBe('{"code":7}');
  expect(messageOf(undefined)).toBe("unknown error");
});
