import { expect, open, test, type StubResponse, type StubRequest } from "nsh/test";

const base = "https://mt-dev-inbox-wati-agent-platform.watiapp.io";
const host = "https://mt-dev-inbox-server.watiapp.io";
const session = { host, tenantId: "42", token: "operator", savedAt: Date.now() };
const key = `wati.ai.v1.${JSON.stringify([base, host, "42", "verified"])}`;
const stream = `POST ${base}/chat/stream`;
const turn = `${base}/threads/thread1/turns/turn1`;
const stop = `${turn}/stop`;
const refresh = `${host}/42/api/v1/accounts/refreshToken`;
const headers = { "Content-Type": "text/event-stream" };
const started = 'event: turn_started\ndata: {"turn_id":"turn1"}\n\n';
const delta = 'event: llm_stream\ndata: {"content":"Draft answer"}\n\n';
const done = 'event: done\ndata: {"message":{"role":"assistant","text":"Final answer"}}\n\n';
async function connected(routes: Record<string, StubResponse | ((r: StubRequest) => StubResponse)> = {}, saved = "", manualClock = false) {
  const app = await open("../App.tsx", {
    width: 392, height: 560, platform: "web", clock: manualClock ? {} : undefined,
    storage: { "wati.session.v1": JSON.stringify(session), [key]: saved },
    network: {
      [`${base}/me`]: { body: { tenant_id: "42", verified_user_id: "verified" } },
      [`POST ${base}/threads`]: { status: 201, body: { id: "thread1" } },
      [stream]: { headers, body: started + delta + done },
      ...routes,
      [`POST ${host}/*`]: { body: { ok: true, conversations: [] } },
    },
  });
  await app.waitUntil(() => app.requests().some(r => r.url.endsWith("/conversations/list")));
  await app.press("id:ai-row");
  await app.waitFor("id:ai-input");
  await app.wait(100);
  return app;
}

async function ask(app: Awaited<ReturnType<typeof connected>>, prompt: string) {
  await app.type("id:ai-input", prompt);
  await app.press("id:ai-send");
}

test("the pinned assistant opens Settings without contacting the agent in demo mode", async () => {
  const app = await open("../App.tsx", { width: 392, height: 560 });
  await app.press("id:ai-row");
  await app.press("id:ai-settings");
  await app.waitFor("id:settings-sheet");
  expect(app.requests().some(r => r.url.startsWith(base))).toBe(false);
});

test("Wati AI streams a reply, reuses the verified thread and starts a new chat", async () => {
  const app = await connected({ [stream]: { headers, body: started + delta, parts: [{ body: done, delay: 650 }] } });
  await ask(app, "How many chats?");
  await app.waitFor("Draft answer");
  await app.waitFor("Final answer");
  expect(app.storage()[key]).toBe("thread1");
  await app.press("id:ai-back");
  await app.press("id:ai-row");
  await app.type("id:ai-input", "And yesterday?");
  await app.keyboard.press("enter");
  await app.waitUntil(() => app.texts().filter(t => t === "Final answer").length === 2);
  const requests = app.requests().filter(r => r.url === base + "/chat/stream");
  expect(requests).toHaveLength(2);
  const [first, second] = requests.map(r => JSON.parse(r.body || "{}"));
  expect(first.thread_id).toBe("thread1");
  expect(second.thread_id).toBe(first.thread_id);
  expect(second.text).toBe("And yesterday?");
  expect(second.input_key === first.input_key).toBe(false);
  const h = Object.fromEntries(Object.entries(requests[0].headers).map(([k, v]) => [k.toLowerCase(), v]));
  expect(h["x-user-id"]).toBe("verified");
  expect(h["x-tenant-id"]).toBe("42");
  expect(h["x-wati-token"]).toBe("operator");
  expect(app.requests().filter(r => r.url.endsWith("/threads"))).toHaveLength(1);
  await app.press("id:ai-new");
  await app.waitUntil(() => !app.storage()[key]);
  expect(app.texts()).not.toContain("Final answer");
});

test("Wati AI restores history only after tenant verification", async () => {
  const app = await connected({ [`${base}/threads/old/messages?include_recent=1`]: { body: {
    thread_id: "old", messages: [{ id: "m1", role: "assistant", text: "Previous reply" }],
  } } }, "old");
  await app.waitFor("Previous reply");
  expect(app.requests().some(r => r.url.endsWith("/threads"))).toBe(false);
});

test("New chat clears a saved thread after history fails to load", async () => {
  const app = await connected({
    [`${base}/threads/old/messages?include_recent=1`]: { status: 500, body: {} },
  }, "old");
  await app.waitFor("id:ai-retry");
  await app.press("id:ai-new");
  await app.waitUntil(() => !app.storage()[key]);
  await ask(app, "Fresh question");
  await app.waitFor("Final answer");
  const request = app.requests().find(r => r.url.endsWith("/chat/stream"));
  expect(JSON.parse(request?.body || "{}").thread_id).toBe("thread1");
});

test("history ending in a user turn restores its committed answer", async () => {
  const app = await connected({
    [`${base}/threads/thread1/messages?include_recent=1`]: { body: {
      thread_id: "thread1", messages: [{ id: "m1", role: "user", text: "Pending question", turn_id: "turn1" }],
    } },
    [`GET ${turn}`]: { body: { status: "completed", message: { text: "Restored answer" } } },
  }, "thread1");
  await app.waitFor("Restored answer");
  expect(app.texts()).toContain("Pending question");
  expect(app.requests().some(r => r.url.endsWith("/chat/stream"))).toBe(false);
});

test("a mismatched AI identity cannot read history or submit a prompt", async () => {
  const app = await connected({ [`${base}/me`]: { body: { tenant_id: "other", verified_user_id: "verified" } } }, "old");
  await app.waitFor("id:ai-retry");
  await ask(app, "Hello");
  await app.wait(100);
  expect(app.requests().filter(r => r.url.startsWith(base) && !r.url.endsWith("/me"))).toHaveLength(0);
});

test("an interrupted AI turn retries with its original input key", async () => {
  let count = 0;
  const app = await connected({
    [stream]: () => ({ headers, body: ++count === 1 ? started + delta : started + done }),
    [`GET ${turn}`]: { status: 404, body: {} },
  });
  await ask(app, "Hello");
  await app.waitFor("id:ai-retry");
  await app.press("id:ai-retry");
  await app.waitFor("Final answer");
  const keys = app.requests().filter(r => r.url.endsWith("/chat/stream")).map(r => JSON.parse(r.body || "{}").input_key);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
});

test("retry after editing submits the new text with a fresh input key", async () => {
  let count = 0;
  const app = await connected({
    [stream]: () => ({ headers, body: ++count === 1 ? started + delta : started + done }),
    [`GET ${turn}`]: { status: 404, body: {} },
  });
  await ask(app, "Show orders");
  await app.waitFor("id:ai-retry");
  await app.type("id:ai-input", " from yesterday");
  await app.press("id:ai-retry");
  await app.waitFor("Final answer");
  const calls = app.requests().filter(r => r.url.endsWith("/chat/stream")).map(r => JSON.parse(r.body || "{}"));
  expect(calls).toHaveLength(2);
  expect(calls[0].text).toBe("Show orders");
  expect(calls[1].text).toBe("Show orders from yesterday");
  expect(!!calls[1].input_key && calls[1].input_key !== calls[0].input_key).toBe(true);
});

test("stop cancels the active AI turn on the server", async () => {
  const app = await connected({ [stream]: { headers, body: started + delta, open: true }, [`POST ${stop}`]: { body: { status: "stopped" } } });
  await ask(app, "Stop me");
  await app.waitFor("Draft answer");
  await app.press("id:ai-stop");
  await app.waitFor("id:ai-send");
  expect(app.requests().filter(r => r.url === stop)).toHaveLength(1);
});

test("stop before the first event finds the turn by its input key", async () => {
  const inputs = `${base}/threads/thread1/inputs/`;
  const app = await connected({
    [stream]: { headers, body: "", open: true },
    [`GET ${inputs}*`]: { body: { turn_id: "turn1" } },
    [`POST ${stop}`]: { body: { status: "stopped" } },
  });
  await ask(app, "Stop before streaming");
  await app.waitUntil(() => app.requests().some(r => r.url.endsWith("/chat/stream")));
  await app.press("id:ai-stop");
  await app.waitUntil(() => app.texts().some(t => t.includes("Reply stopped")));
  const request = app.requests().find(r => r.url.endsWith("/chat/stream"));
  const { input_key } = JSON.parse(request?.body || "{}");
  expect(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(input_key)).toBe(true);
  const calls = app.requests().filter(r => r.url.startsWith(inputs) || r.url === stop);
  expect(calls).toHaveLength(2);
  expect(calls[0].url).toBe(inputs + input_key);
  expect(calls[1].url).toBe(stop);
});

test("a failed stop leaves a running turn stoppable", async () => {
  let attempts = 0;
  const app = await connected({
    [stream]: { headers, body: started + delta, open: true },
    [`POST ${stop}`]: () => ++attempts === 1 ? { status: 500, body: {} } : { body: { status: "stopped" } },
    [`GET ${turn}`]: { body: { status: "running" } },
  });
  await ask(app, "Stop twice");
  await app.waitFor("Draft answer");
  await app.press("id:ai-stop");
  await app.waitUntil(() => app.requests().some(r => r.url === turn));
  await app.waitFor("id:ai-stop");
  expect(app.texts().some(t => t.includes("Reply stopped"))).toBe(false);
  await app.press("id:ai-stop");
  await app.waitUntil(() => app.texts().some(t => t.includes("Reply stopped")));
  expect(attempts).toBe(2);
});

test("an SSE error carrying the only turn ID recovers the committed reply", async () => {
  const app = await connected({
    [stream]: { headers, body: 'event: error\ndata: {"turn_id":"turn1","message":"interrupted"}\n\n' },
    [`GET ${turn}`]: { body: { status: "completed", message: { text: "Committed reply" } } },
  });
  await ask(app, "Check my messages");
  await app.waitFor("Committed reply");
  expect(app.requests().filter(r => r.url.endsWith("/chat/stream"))).toHaveLength(1);
});

test("a dropped stream recovers the committed answer without a second prompt", async () => {
  const app = await connected({
    [stream]: { headers, body: started + delta },
    [`${base}/threads/thread1/turns/turn1`]: { body: { status: "completed", message: { text: "Recovered" } } },
  });
  await ask(app, "Check the inbox");
  await app.waitFor("Recovered");
  expect(app.requests().filter(r => r.url.endsWith("/chat/stream"))).toHaveLength(1);
});

test("AI renews the operator token on 401 and keeps the prompt identity", async () => {
  const app = await connected({
    [`POST ${refresh}`]: { body: { token: "renewed" } },
    [stream]: r => Object.values(r.headers).includes("renewed")
      ? { headers, body: started + done } : { status: 401, body: {} },
  });
  await ask(app, "Summarize my inbox");
  await app.waitFor("Final answer");
  const calls = app.requests().filter(r => r.url.endsWith("/chat/stream"));
  expect(calls).toHaveLength(2);
  expect(calls[0].body).toBe(calls[1].body);
  expect(app.requests().some(r => r.url.includes("/sendTextMessage"))).toBe(false);
});

test("WORKSPACE_FORBIDDEN refreshes once and verifies the workspace before replaying the same input", async () => {
  const app = await connected({
    [`POST ${refresh}`]: { body: { token: "renewed" } },
    [stream]: r => Object.values(r.headers).includes("renewed")
      ? { headers, body: started + done } : { status: 403, body: { code: "WORKSPACE_FORBIDDEN" } },
  });
  await ask(app, "Summarize my inbox");
  await app.waitFor("Final answer");
  const calls = app.requests().filter(r => r.url.endsWith("/chat/stream") || r.url === refresh || r.url === `${base}/me`);
  expect(calls).toHaveLength(5);
  expect(calls[0].url).toBe(`${base}/me`);
  expect(calls[1].url).toBe(`${base}/chat/stream`);
  expect(calls[2].url).toBe(refresh);
  expect(calls[3].url).toBe(`${base}/me`);
  expect(Object.values(calls[3].headers).includes("renewed")).toBe(true);
  expect(calls[4].url).toBe(calls[1].url);
  expect(calls[4].body).toBe(calls[1].body);
});

test("a different verified user after renewal cannot receive the old prompt", async () => {
  const app = await connected({
    [`POST ${refresh}`]: { body: { token: "renewed" } },
    [`${base}/me`]: r => ({ body: {
      tenant_id: "42", verified_user_id: Object.values(r.headers).includes("renewed") ? "another" : "verified",
    } }),
    [stream]: { status: 401, body: {} },
  });
  await ask(app, "Private prompt");
  await app.waitFor("id:ai-retry");
  expect(app.requests().filter(r => r.url === `${base}/me`)).toHaveLength(2);
  expect(app.requests().filter(r => r.url.endsWith("/chat/stream"))).toHaveLength(1);
});

test("a forbidden AI request leaves the inbox connected", async () => {
  const app = await connected({ [stream]: { status: 403, body: { errorCode: "paid_plan_required" } } });
  await ask(app, "Hello");
  await app.waitFor("Wati AI is unavailable for this account.");
  await app.press("id:ai-back");
  await app.waitFor("id:ai-row");
  expect(app.count("id:settings-sheet")).toBe(0);
  expect(app.requests().some(r => r.url.endsWith("/refreshToken"))).toBe(false);
  expect(app.requests().some(r => r.url.includes("/sendTextMessage"))).toBe(false);
});

test("history switches to a verified recent thread without submitting a prompt", async () => {
  const app = await connected({
    [`${base}/recent?limit=20`]: { body: { recent: [{ id: "saved", title: "Last week" }] } },
    [`${base}/threads/saved/messages?include_recent=1`]: { body: { thread_id: "saved", messages: [
      { id: "a", role: "assistant", text: "Saved reply" },
    ] } },
  });
  await app.press("id:ai-history");
  await app.waitFor("Last week");
  await app.press("id:ai-history-saved");
  await app.waitFor("Saved reply");
  expect(app.storage()[key]).toBe("saved");
  expect(app.requests().some(r => r.url.endsWith("/chat/stream"))).toBe(false);
});

test("copy keeps the original markdown and follow-ups wait for confirmation", async () => {
  const text = "## Today\n- **12 chats**\n- [Report](https://wati.io/report)";
  const app = await connected({ [stream]: { body: { message: { text }, follow_ups: ["By team?"] } } });
  await ask(app, "Today's chats");
  await app.waitFor("Report");
  await app.press("Copy");
  await app.waitUntil(() => app.clipboard() === text);
  await app.press("By team?");
  expect(app.requests().filter(r => r.url.endsWith("/chat/stream"))).toHaveLength(1);
  await app.press("id:ai-send");
  await app.waitUntil(() => app.requests().filter(r => r.url.endsWith("/chat/stream")).length === 2);
  const calls = app.requests().filter(r => r.url.endsWith("/chat/stream"));
  expect(JSON.parse(calls[1].body || "{}").text).toBe("By team?");
});

test("stopping waits for a terminal status and preserves a completed response", async () => {
  let polls = 0;
  const app = await connected({
    [stream]: { headers, body: started + delta, open: true },
    [`POST ${stop}`]: { body: { status: "stopping" } },
    [`GET ${turn}`]: () => ({ body: ++polls === 1 ? { status: "stopping" } : { status: "done", message: { text: "Already done" } } }),
  });
  await ask(app, "Run report");
  await app.waitFor("Draft answer");
  await app.press("id:ai-stop");
  await app.waitFor("Already done");
  expect(app.texts()).not.toContain("Reply stopped.");
});

test("unknown results keep the draft reply and retry only the status lookup", async () => {
  let polls = 0;
  const app = await connected({
    [stream]: { headers, body: started + delta },
    [`GET ${turn}`]: () => ++polls < 4 ? { status: 503, body: {} }
      : { body: { status: "done", message: { text: "Recovered after outage" } } },
  });
  await ask(app, "Avoid duplicates");
  await app.waitFor("id:ai-retry", { timeout: 8000 });
  expect(app.texts()).toContain("Draft answer");
  await app.press("id:ai-retry");
  await app.waitFor("Recovered after outage");
  expect(app.requests().filter(r => r.url.endsWith("/chat/stream"))).toHaveLength(1);
});

test("stop tolerates a receipt not yet visible before the first frame", async () => {
  let reads = 0;
  const app = await connected({
    [stream]: { headers, body: "", open: true },
    [`GET ${base}/threads/thread1/inputs/*`]: () => ++reads === 1 ? { status: 404 } : { body: { turn_id: "turn1" } },
    [`POST ${stop}`]: { body: { status: "stopped" } },
  });
  await ask(app, "Stop early");
  await app.waitFor("id:ai-stop");
  await app.press("id:ai-stop");
  await app.waitFor("Reply stopped.");
  expect(reads).toBe(2);
});

test("heartbeats extend the stream deadline and idle recovery reads the same turn", async () => {
  const app = await connected({
    [stream]: { headers, body: started + delta, parts: [{ body: ": heartbeat\n\n", delay: 60000 }], open: true },
    [`GET ${turn}`]: { body: { status: "done", message: { text: "Long report" } } },
  }, "", true);
  if (!app.clock) throw new Error("Expected manual clock");
  await ask(app, "Take your time");
  await app.waitFor("Draft answer");
  await app.clock.fastForward(61000);
  await app.clock.fastForward(60000);
  expect(app.requests().some(r => r.url === turn)).toBe(false);
  await app.clock.fastForward(31000);
  await app.waitFor("Long report");
  expect(app.requests().filter(r => r.url.endsWith("/chat/stream"))).toHaveLength(1);
});
