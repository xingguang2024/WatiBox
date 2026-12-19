import { expect, open, test, type StubResponse, type StubRequest } from "nsh/test";

const base = "https://mt-dev-inbox-wati-agent-platform.watiapp.io";
const host = "https://mt-dev-inbox-server.watiapp.io";
const session = { host, tenantId: "42", token: "operator", savedAt: Date.now() };
const key = `wati.ai.v1.${JSON.stringify([base, host, "42", "verified"])}`;
const stream = `POST ${base}/chat/stream`;
const headers = { "Content-Type": "text/event-stream" };
const started = 'event: turn_started\ndata: {"turn_id":"turn1"}\n\n';
const delta = 'event: llm_stream\ndata: {"content":"Draft answer"}\n\n';
const done = 'event: done\ndata: {"message":{"role":"assistant","text":"Final answer"}}\n\n';
async function connected(routes: Record<string, StubResponse | ((r: StubRequest) => StubResponse)> = {}, saved = "") {
  const app = await open("../App.tsx", {
    width: 392, height: 560, platform: "web",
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

test("a mismatched AI identity cannot read history or submit a prompt", async () => {
  const app = await connected({ [`${base}/me`]: { body: { tenant_id: "other", verified_user_id: "verified" } } }, "old");
  await app.waitFor("id:ai-retry");
  await ask(app, "Hello");
  await app.wait(100);
  expect(app.requests().filter(r => r.url.startsWith(base) && !r.url.endsWith("/me"))).toHaveLength(0);
});

test("an interrupted AI turn retries with its original input key", async () => {
  let count = 0;
  const app = await connected({ [stream]: () => ({ headers, body: ++count === 1 ? started + delta : started + done }) });
  await ask(app, "Hello");
  await app.waitFor("id:ai-retry");
  await app.press("id:ai-retry");
  await app.waitFor("Final answer");
  const keys = app.requests().filter(r => r.url.endsWith("/chat/stream")).map(r => JSON.parse(r.body || "{}").input_key);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBe(keys[1]);
});

test("stop cancels the active AI turn on the server", async () => {
  const stop = `${base}/threads/thread1/turns/turn1/stop`;
  const app = await connected({ [stream]: { headers, body: started + delta, open: true }, [`POST ${stop}`]: { body: { ok: true } } });
  await ask(app, "Stop me");
  await app.waitFor("Draft answer");
  await app.press("id:ai-stop");
  await app.waitFor("id:ai-send");
  expect(app.requests().filter(r => r.url === stop)).toHaveLength(1);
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
    [`POST ${host}/42/api/v1/accounts/refreshToken`]: { body: { token: "renewed" } },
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
