// Native client for the Ask Wati panel. Only the last thread ID is stored locally.
import { localeSettings, signal, Storage } from "nsh";
import { currentSession, sessionStatus, UnauthorizedError } from "./api";
import { t } from "./i18n";
import { withAuth } from "./live";
import type { Session } from "./session";
import { live } from "./state";
import { finalAnswer, historyMessages, readTurn, type AIMessage } from "./watiAITransport";

export const aiMessages = signal<AIMessage[]>([]);
export const aiBusy = signal(false);
export const aiStopping = signal(false);
export const aiError = signal("");
export const aiDraft = signal("");
export const aiSending = signal(false);

// The web host injects ASK_WATI_PANEL_URL. Never derive a token destination
// from an arbitrary pasted hostname, or silently send a QA token to prod.
export function agentOrigin(host: string): string | null {
  if (/^https:\/\/mt-dev[-\w]*\.watiapp\.io$/.test(host)) return "https://mt-dev-inbox-wati-agent-platform.watiapp.io";
  if (/^https:\/\/(?![^.]*\b(?:qa|dev|staging)\b)[\w-]+\.wati\.io$/.test(host)) return "https://wati-agent-platform.wati.io";
  return null;
}

interface Conversation {
  owner: Session;
  origin: string;
  user: string;
  key: string;
  thread: string;
  ready: boolean;
}
interface Prompt { text: string; key: string }
let chat: Conversation | undefined;
let failed: Prompt | undefined;
let active: AbortController | undefined;
let turn = "";

function current(c: Conversation): boolean {
  return c === chat && live() && currentSession() === c.owner;
}

export function resetAI(): void {
  if (!chat) return;
  chat = undefined;
  active?.abort();
  active = undefined;
  failed = undefined;
  turn = "";
  aiMessages.set([]);
  aiBusy.set(false);
  aiStopping.set(false);
  aiSending.set(false);
  aiError.set("");
  aiDraft.set("");
}

async function request(c: Conversation, path: string, signal: AbortSignal, body?: object): Promise<Response> {
  return withAuth(async () => {
    if (!current(c) || signal.aborted) throw new Error();
    const res = await fetch(c.origin + path, {
      method: body ? "POST" : "GET", signal, redirect: "error",
      headers: {
        "X-Tenant-Id": c.owner.tenantId, "X-Wati-Token": c.owner.token,
        ...(c.user ? { "X-User-Id": c.user, "X-Wati-Task-Authorization": "1" } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) throw new UnauthorizedError();
    if (res.status === 403) throw new Error(t("ai.denied"));
    if (res.status === 429) throw new Error(t("ai.limit"));
    if (!res.ok && !(res.status === 404 && path.endsWith("/messages?include_recent=1"))) throw new Error();
    return res;
  }, "ai");
}

function threadPath(c: Conversation): string {
  return `/threads/${encodeURIComponent(c.thread)}`;
}

async function restore(c: Conversation, signal: AbortSignal): Promise<void> {
  if (c.ready) return;
  const me = await (await request(c, "/me", signal)).json();
  if (me.tenant_id !== c.owner.tenantId || typeof me.verified_user_id !== "string" || !me.verified_user_id.trim()) {
    throw new Error(t("ai.denied"));
  }
  c.user = me.verified_user_id;
  c.key = `wati.ai.v1.${JSON.stringify([c.origin, c.owner.host, c.owner.tenantId, c.user])}`;
  c.thread = await Storage.getItem(c.key) || "";
  if (c.thread) {
    const response = await request(c, `${threadPath(c)}/messages?include_recent=1`, signal);
    if (response.status === 404) {
      c.thread = "";
      await Storage.removeItem(c.key);
    } else {
      const data = await response.json();
      if (data.thread_id !== c.thread || !Array.isArray(data.messages)) throw new Error();
      if (current(c)) aiMessages.set(historyMessages(data));
    }
  }
  c.ready = true;
}

// A lost stream may already have completed on the server. Resolve its receipt
// before offering a retry, and never automatically submit a second prompt.
async function recover(c: Conversation, key: string, signal: AbortSignal): Promise<string> {
  if (!turn) {
    const receipt = await (await request(c, `${threadPath(c)}/inputs/${encodeURIComponent(key)}`, signal)).json();
    if (!current(c) || signal.aborted || typeof receipt.turn_id !== "string" || !receipt.turn_id) throw new Error();
    turn = receipt.turn_id;
  }
  const path = `${threadPath(c)}/turns/${encodeURIComponent(turn)}`;
  for (let delay = 2000; current(c) && !signal.aborted; delay = Math.min(10000, delay * 1.5)) {
    const response = await request(c, path, signal);
    const status = await response.json();
    if (status.message) return finalAnswer(status.message);
    if (status.status !== "running" && status.status !== "stopping") break;
    await new Promise<void>(resolve => {
      const finish = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", finish);
        resolve();
      };
      const timer = setTimeout(finish, delay);
      signal.addEventListener("abort", finish);
    });
  }
  throw new Error(t("ai.interrupted"));
}

async function run(c: Conversation, prompt?: Prompt): Promise<void> {
  if (!current(c) || aiBusy()) return;
  const controller = new AbortController();
  active = controller;
  const timer = setTimeout(() => controller.abort(), prompt ? 180_000 : 25_000);
  aiBusy.set(true);
  aiError.set("");
  let before: AIMessage[] | undefined;
  try {
    await restore(c, controller.signal);
    if (!current(c) || !prompt) return;
    if (!c.thread) {
      const created = await (await request(c, "/threads", controller.signal, { kind: "recent" })).json();
      if (!current(c) || typeof created.id !== "string" || !created.id) throw new Error();
      c.thread = created.id;
      await Storage.setItem(c.key, c.thread);
    }
    if (!current(c)) return;
    before = aiMessages();
    const sent = [...before, { id: prompt.key, text: prompt.text, mine: true }];
    const update = (text: string) => {
      if (current(c) && active === controller) aiMessages.set([...sent, { id: `reply-${prompt.key}`, mine: false, text }]);
    };
    update("");
    aiSending.set(true);
    try {
      const response = await request(c, "/chat/stream", controller.signal, {
        thread_id: c.thread, text: prompt.text, input_key: prompt.key, timezone: localeSettings().timeZone,
      });
      update(await readTurn(response, id => {
        if (current(c) && active === controller) turn = id;
      }, update));
    } catch (error) {
      if (controller.signal.aborted || aiStopping() || !current(c) || !(error instanceof Error) ||
          (error.message !== t("ai.interrupted") && !(error instanceof TypeError))) throw error;
      update(await recover(c, prompt.key, controller.signal).catch(() => { throw error; }));
    }
    if (current(c)) failed = undefined;
  } catch (error) {
    if (!current(c)) return;
    if (before && aiStopping()) {
      aiMessages.set([...aiMessages().slice(0, -1), { id: `stopped-${turn}`, mine: false, text: t("ai.stopped") }]);
      return;
    }
    if (before) aiMessages.set(before);
    failed = prompt;
    if (prompt && !aiDraft()) aiDraft.set(prompt.text);
    const message = error instanceof Error ? error.message : "";
    const safe = [t("ai.denied"), t("ai.limit"), t("ai.interrupted")];
    const expired = error instanceof UnauthorizedError && sessionStatus()?.failure !== "transient";
    aiError.set(expired ? t("ai.expired") : safe.includes(message) ? message : t("ai.unavailable"));
  } finally {
    clearTimeout(timer);
    if (active === controller) {
      active = undefined;
      turn = "";
      aiSending.set(false);
      aiStopping.set(false);
      aiBusy.set(false);
    }
  }
}

export async function openAIChat(): Promise<void> {
  const owner = currentSession();
  if (!owner || !live()) return;
  if (chat?.owner !== owner) {
    resetAI();
    const origin = agentOrigin(owner.host);
    if (!origin) {
      aiError.set(t("ai.denied"));
      return;
    }
    chat = { owner, origin, user: "", thread: "", key: "", ready: false };
  }
  if (!chat.ready) await run(chat);
}

export async function sendAI(): Promise<void> {
  const text = aiDraft().trim();
  if (!chat || !text || aiBusy()) return;
  const prompt = failed?.text === text ? failed : { text, key: crypto.randomUUID() };
  aiDraft.set("");
  await run(chat, prompt);
}

export async function retryAI(): Promise<void> {
  if (!chat || !failed) return openAIChat();
  if (aiDraft().trim() === failed.text) aiDraft.set("");
  await run(chat, failed);
}

export async function newAI(): Promise<void> {
  const c = chat;
  if (!c || !current(c) || aiBusy() || !c.ready) return;
  aiBusy.set(true);
  try {
    await Storage.removeItem(c.key);
    if (!current(c)) return;
    c.thread = "";
    failed = undefined;
    aiError.set("");
    aiDraft.set("");
    aiMessages.set([]);
  } catch {
    if (current(c)) aiError.set(t("ai.unavailable"));
  } finally {
    if (current(c)) aiBusy.set(false);
  }
}

export async function stopAI(): Promise<void> {
  const c = chat, controller = active;
  if (!c || !controller || !current(c) || aiStopping()) return;
  aiStopping.set(true);
  if (turn) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 8000);
    try {
      await request(c, `${threadPath(c)}/turns/${encodeURIComponent(turn)}/stop`, stop.signal, {});
    } catch {
      if (active === controller) aiError.set(t("ai.interrupted"));
    } finally {
      clearTimeout(timer);
    }
  }
  controller.abort();
}
