import { agentOrigin } from "./watiAI";
import { expect, test } from "nsh/test";
import { t } from "./i18n";
import { historyMessages, readTurn } from "./watiAITransport";

test("history only shows authored messages and public text blocks", () => {
  const messages = [
    { id: "a", role: "user", origin: "system", text: "hidden" },
    { id: "b", role: "user", text: "hello" },
    { id: "c", role: "tool", text: "hidden" },
    { id: "d", role: "assistant", blocks: [
      { type: "reasoning", data: { text: "hidden" } },
      { type: "text", data: { text: "hello" } },
      { type: "markdown", data: { markdown: "**world**" } },
    ] },
    { id: "e", role: "assistant", blocks: [{ type: "card", data: { text: "hidden" } }] },
  ];
  expect(historyMessages({ messages })).toEqual([
    { id: "b", text: "hello", mine: true },
    { id: "d", text: "hello\n\n**world**", mine: false },
    { id: "e", text: t("ai.unsupported"), mine: false },
  ]);
});

function stream(...events: [string, object][]) {
  const body = events.map(([event, data]) => `event: ${event}\r\ndata: ${JSON.stringify(data)}\r\n\r\n`).join("");
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

test("invalidated drafts clear, stale deltas stay hidden and done wins", async () => {
  const updates: string[] = [];
  const a = { candidate_id: "a" }, b = { candidate_id: "b" };
  const response = stream(
    ["turn_started", { turn_id: "turn" }], ["candidate_started", a],
    ["llm_stream", { ...a, content: "draft" }], ["candidate_invalidated", a],
    ["llm_stream", { ...a, content: "late" }], ["candidate_started", b],
    ["reasoning", { content: "hidden" }], ["llm_stream", { ...b, content: "new" }],
    ["llm_stream", { ...b, content: " draft" }], ["done", { message: { text: "final" } }],
  );
  const add = (value: string) => updates.push(value);
  expect(await readTurn(response, add, add)).toBe("final");
  expect(updates).toEqual(["turn", "draft", "", "new", "new draft"]);
});

test("JSON fallback uses turn_id and message", async () => {
  const response = new Response(JSON.stringify({ turn_id: "id", message: { text: "answer" } }));
  let id = "";
  expect(await readTurn(response, value => { id = value; }, () => {})).toBe("answer");
  expect(id).toBe("id");
});

test("incomplete streams and server errors never expose diagnostics", async () => {
  const result = (response: Response) => readTurn(response, () => {}, () => {}).catch(error => error.message);
  expect(await result(stream(["llm_stream", { content: "partial" }]))).toBe(t("ai.interrupted"));
  expect(await result(stream(["error", { error: "internal details" }]))).toBe(t("ai.unavailable"));
});

test("agent hosts are fixed per environment and unknown hosts are rejected", () => {
  expect(agentOrigin("https://live-mt-server.wati.io")).toBe("https://wati-agent-platform.wati.io");
  expect(agentOrigin("https://mt-dev-analytics-server.watiapp.io")).toBe("https://mt-dev-inbox-wati-agent-platform.watiapp.io");
  expect(agentOrigin("https://qa-server.wati.io")).toBe(null);
  expect(agentOrigin("https://live-mt-server.wati.io.example.org")).toBe(null);
});
