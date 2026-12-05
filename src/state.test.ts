// List merging has two meanings, and confusing them loses a page: a refresh
// replaces the list, a "load more" must not.
import { expect, test } from "nsh/test";
import { appendChannels, channels, mergeChannels, replaceChannels } from "./state";
import { knownChannelIds } from "./live";
import type { Channel } from "./types";

function row(id: string): Channel {
  return {
    id,
    name: id,
    handle: "",
    hue: 0,
    type: "whatsapp",
    status: "open",
    unread: 0,
    windowClosesAt: 0,
    messages: [{ id: `${id}_m`, text: "hi", at: 1, mine: false }],
  };
}

test("a later page is appended under the rows already shown", () => {
  replaceChannels([row("a"), row("b")]);
  appendChannels([row("b"), row("c")]);
  expect(channels().map((c) => c.id)).toEqual(["a", "b", "c"]);
  // The known row keeps its loaded thread.
  expect(channels()[1].messages[0].id).toBe("b_m");
});

test("a refreshed page replaces the list", () => {
  replaceChannels([row("a"), row("b")]);
  mergeChannels([row("c")]);
  expect(channels().map((c) => c.id)).toEqual(["c"]);
});

test("search knows which channels the list belongs to", () => {
  replaceChannels([
    { ...row("a"), channelId: "ch1" },
    { ...row("b"), channelId: "ch1" },
    { ...row("c"), channelId: "ch2" },
    { ...row("d") },
  ]);
  // An empty list makes the server match nothing, so this must never be [].
  expect(knownChannelIds().sort()).toEqual(["ch1", "ch2"]);
});
