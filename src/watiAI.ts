// Ask Wati keeps its history on the platform. Only the selected thread ID is local.
import { localeSettings, signal, Storage } from "nsh";
import { currentSession, sessionStatus, UnauthorizedError } from "./api";
import { t } from "./i18n";
import { withAuth } from "./live";
import type { Session } from "./session";
import { live } from "./state";
import { finalAnswer, historyMessages, readTurn, suggestionsOf, TurnInterrupted, type AIMessage } from "./watiAITransport";

export const aiMessages = signal<AIMessage[]>([]);
export const aiBusy = signal(false);
export const aiStopping = signal(false);
export const aiError = signal("");
export const aiDraft = signal("");
export const aiSending = signal(false);
export const aiProgress = signal("");
export const aiSuggestions = signal<string[]>([]);
export const aiRecent = signal<{ id: string; title: string }[]>([]);
export const aiBrowsing = signal(false);
export const aiVerified = signal(false);
export const aiPending = signal(false);

export function agentOrigin(host: string): string | null {
  if (/^https:\/\/mt-dev[-\w]*\.watiapp\.io$/.test(host)) return "https://mt-dev-inbox-wati-agent-platform.watiapp.io";
  if (/^https:\/\/(?![^.]*\b(?:qa|dev|staging)\b)[\w-]+\.wati\.io$/.test(host)) return "https://wati-agent-platform.wati.io";
  return null;
}

interface Conversation {
  owner: Session;
  origin: string;
  user: string;
  verifiedToken: string;
  key: string;
  thread: string;
  ready: boolean;
}
interface Prompt { text: string; key: string }
interface Turn {
  id: string;
  key: string;
  sent: AIMessage[];
  answer?: string;
}
let chat: Conversation | undefined;
let failed: Prompt | undefined;
let active: AbortController | undefined;
let pending: Turn | undefined;

function current(c: Conversation): boolean {
  return c === chat && live() && currentSession() === c.owner;
}

function clearThread() {
  pending = undefined;
  failed = undefined;
  aiPending.set(false);
  aiMessages.set([]);
  aiDraft.set("");
  aiSuggestions.set([]);
  aiError.set("");
  aiBrowsing.set(false);
}

export function resetAI(): void {
  if (!chat) return;
  chat = undefined;
  active?.abort();
  active = undefined;
  clearThread();
  aiRecent.set([]);
  aiVerified.set(false);
  aiProgress.set("");
  aiBusy.set(false);
  aiStopping.set(false);
  aiSending.set(false);
}

class Missing extends Error {}
class Unavailable extends Error {}
class Denied extends UnauthorizedError {}

// Always verify a rotated token before attaching the old user's thread or input.
async function request(c: Conversation, path: string, signal: AbortSignal, body?: object): Promise<Response> {
  return withAuth(async () => {
    const token = c.owner.token;
    const check = () => {
      if (!current(c) || signal.aborted || token !== c.owner.token) throw new Unavailable();
    };
    async function fetchPath(url: string, payload?: object) {
      check();
      const res = await fetch(c.origin + url, {
        method: payload ? "POST" : "GET", signal, redirect: "error",
        headers: {
          "X-Tenant-Id": c.owner.tenantId, "X-Wati-Token": token,
          ...(url !== "/me" ? { "X-User-Id": c.user, "X-Wati-Task-Authorization": "1" } : {}),
          ...(payload ? { "Content-Type": "application/json" } : {}),
        },
        body: payload ? JSON.stringify(payload) : undefined,
      }).catch(() => { throw new Unavailable(); });
      if (res.status === 401) throw new UnauthorizedError();
      if (res.status === 403) {
        const data = await res.json().catch(() => null);
        if ((data?.code ?? data?.errorCode) === "WORKSPACE_FORBIDDEN") throw new Denied();
        throw new Error(t("ai.denied"));
      }
      if (res.status === 404) throw new Missing();
      if (res.status === 429) throw new Error(t("ai.limit"));
      if (res.status >= 500) throw new Unavailable();
      if (!res.ok) throw new Error();
      return res;
    }
    if (c.verifiedToken !== token || path === "/me") {
      const response = await fetchPath("/me");
      const me = await response.json();
      check();
      if (me.tenant_id !== c.owner.tenantId || typeof me.verified_user_id !== "string" || !me.verified_user_id.trim() ||
          (c.user && me.verified_user_id !== c.user)) {
        const changed = !!c.user;
        resetAI();
        aiError.set(t(changed ? "ai.changed" : "ai.denied"));
        throw new Error();
      }
      c.user = me.verified_user_id;
      c.verifiedToken = token;
      c.key = `wati.ai.v1.${JSON.stringify([c.origin, c.owner.host, c.owner.tenantId, c.user])}`;
      aiVerified.set(true);
      if (path === "/me") return response;
    }
    return fetchPath(path, body);
  }, "ai");
}

function threadPath(c: Conversation): string {
  return `/threads/${encodeURIComponent(c.thread)}`;
}
function turnPath(c: Conversation, turn: Turn): string {
  return `${threadPath(c)}/turns/${encodeURIComponent(turn.id)}`;
}
function show(turn: Turn, text: string) {
  if (pending !== turn) return;
  aiMessages.set([...turn.sent, { id: `reply-${turn.key}`, mine: false, text }]);
}
function suggest(items: string[]) {
  aiSuggestions.set([...new Set(items)].slice(0, 3));
}
function finish(turn: Turn, answer: string) {
  if (pending !== turn || turn.answer) return;
  turn.answer = answer;
  show(turn, answer);
  failed = undefined;
  aiError.set("");
  aiPending.set(false);
}

async function identify(c: Conversation, turn: Turn, signal: AbortSignal) {
  if (turn.id) return;
  const path = `${threadPath(c)}/inputs/${encodeURIComponent(turn.key)}`;
  const receipt = await (await request(c, path, signal)).json();
  if (typeof receipt.turn_id !== "string" || !receipt.turn_id) throw new Unavailable();
  turn.id = receipt.turn_id;
}

async function status(c: Conversation, turn: Turn, signal: AbortSignal) {
  await identify(c, turn, signal);
  const data = await (await request(c, turnPath(c, turn), signal)).json();
  if (!current(c) || pending !== turn || turn.answer) return;
  if (data.status === "stopped") finish(turn, t("ai.stopped"));
  else if (data.status === "running" || data.status === "stopping") return data.status;
  else if (data.message) {
    finish(turn, finalAnswer(data.message));
    suggest(suggestionsOf(data.message));
  } else throw new TurnInterrupted();
}

function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish);
    if (signal.aborted) finish();
  });
}

async function recover(c: Conversation, turn: Turn, controller: AbortController) {
  aiProgress.set(t("ai.recovering"));
  let failures = 0;
  for (let delay = 800; current(c) && !controller.signal.aborted && !turn.answer; delay = Math.min(10000, delay * 2)) {
    try {
      const check = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
      if (!await status(c, turn, check)) return;
      failures = 0;
    } catch (error) {
      if (!(error instanceof Unavailable) || ++failures >= 3) throw error;
    }
    await pause(delay, controller.signal);
  }
}

// A stream gets its own idle timeout. A live heartbeat extends the deadline,
// and losing this connection must not abort the separate status requests.
async function stream(c: Conversation, turn: Turn, prompt: Prompt, controller: AbortController) {
  const reader = new AbortController();
  const abort = () => reader.abort();
  controller.signal.addEventListener("abort", abort);
  let timer: number | undefined;
  const activity = () => {
    clearTimeout(timer);
    timer = setTimeout(abort, 90_000);
  };
  activity();
  try {
    const response = await request(c, "/chat/stream", reader.signal, {
      thread_id: c.thread, text: prompt.text, input_key: prompt.key, timezone: localeSettings().timeZone,
    });
    const answer = await readTurn(response, id => { turn.id = id; }, text => show(turn, text), {
      activity,
      tool: label => { if (pending === turn) aiProgress.set(`${t("ai.tool")} ${label}`); },
      suggestions: items => { if (pending === turn) suggest(items); },
    });
    finish(turn, answer);
  } catch (error) {
    if (!current(c) || controller.signal.aborted || turn.answer) return;
    if (!(error instanceof TurnInterrupted || error instanceof Unavailable || reader.signal.aborted)) throw error;
    clearTimeout(timer);
    await recover(c, turn, controller);
  } finally {
    clearTimeout(timer);
    controller.signal.removeEventListener("abort", abort);
  }
}

async function restore(c: Conversation, signal: AbortSignal) {
  if (c.verifiedToken !== c.owner.token) await request(c, "/me", signal);
  if (c.ready) return;
  c.thread = await Storage.getItem(c.key) || "";
  if (c.thread) {
    let data;
    try {
      data = await (await request(c, `${threadPath(c)}/messages?include_recent=1`, signal)).json();
    } catch (error) {
      if (!(error instanceof Missing) || !current(c)) throw error;
      c.thread = "";
      await Storage.removeItem(c.key);
    }
    if (data && current(c)) {
      if (data.thread_id !== c.thread || !Array.isArray(data.messages)) throw new Error();
      const sent = historyMessages(data);
      aiMessages.set(sent);
      const last = data.messages.at(-1);
      if (last?.role === "assistant") suggest(suggestionsOf(last));
      if (last?.role === "user" && last.origin !== "system" && last.turn_id &&
          !data.messages.some((m: { role: string; turn_id?: string; id: string }) =>
            m.role === "assistant" && (m.turn_id === last.turn_id || m.id === last.turn_id))) {
        pending = { sent, id: last.turn_id, key: last.input_key || last.turn_id };
      }
    }
  }
  c.ready = true;
}

async function run(c: Conversation, prompt?: Prompt): Promise<void> {
  if (!current(c) || aiBusy()) return;
  const controller = new AbortController();
  active = controller;
  const timer = setTimeout(() => controller.abort(), 25_000);
  aiBusy.set(true);
  aiError.set("");
  try {
    await restore(c, controller.signal);
    if (!current(c)) return;
    if (prompt && !c.thread) {
      const created = await (await request(c, "/threads", controller.signal, { kind: "recent" })).json();
      if (!current(c) || typeof created.id !== "string" || !created.id) throw new Error();
      c.thread = created.id;
      await Storage.setItem(c.key, c.thread);
    }
    clearTimeout(timer);
    if (!current(c) || controller.signal.aborted) throw new Error();
    if (pending) {
      aiSending.set(true);
      await recover(c, pending, controller);
    } else if (prompt) {
      aiSuggestions.set([]);
      const sent = [...aiMessages(), { id: prompt.key, text: prompt.text, mine: true }];
      pending = { sent, key: prompt.key, id: "" };
      show(pending, "");
      aiSending.set(true);
      await stream(c, pending, prompt, controller);
    }
  } catch (error) {
    if (!current(c) || pending?.answer) return;
    if (pending && error instanceof Unavailable) {
      aiPending.set(true);
      aiError.set(t("ai.pending"));
      return;
    }
    if (pending) {
      aiMessages.set(prompt ? pending.sent.slice(0, -1) : pending.sent);
      pending = undefined;
    }
    failed = prompt;
    if (prompt && !aiDraft()) aiDraft.set(prompt.text);
    const message = error instanceof Error ? error.message : "";
    const safe = [t("ai.denied"), t("ai.limit"), t("ai.interrupted")];
    const expired = error instanceof UnauthorizedError && sessionStatus()?.failure !== "transient";
    aiError.set(error instanceof Denied ? t("ai.denied") : expired ? t("ai.expired") : safe.includes(message) ? message : t("ai.unavailable"));
  } finally {
    clearTimeout(timer);
    if (active === controller) {
      active = undefined;
      if (pending?.answer) pending = undefined;
      aiPending.set(!!pending);
      aiSending.set(false);
      aiStopping.set(false);
      aiProgress.set("");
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
    chat = { owner, origin, user: "", verifiedToken: "", thread: "", key: "", ready: false };
  }
  if (!chat.ready || pending || chat.verifiedToken !== owner.token) await run(chat);
}

export async function sendAI(): Promise<void> {
  const text = aiDraft().trim();
  if (!chat || !text || aiBusy() || pending || !aiVerified()) return;
  const prompt = failed?.text === text ? failed : { text, key: crypto.randomUUID() };
  aiDraft.set("");
  await run(chat, prompt);
}

export async function retryAI(): Promise<void> {
  if (aiBrowsing()) return browseAI();
  if (pending || !chat || !failed) return openAIChat();
  if (aiDraft().trim()) return sendAI();
  // Clearing the failed text should never re-submit it without confirmation.
  aiDraft.set(failed.text);
}

async function manage(c: Conversation, action: (signal: AbortSignal) => Promise<void>) {
  if (aiBusy() || !current(c)) return;
  const controller = new AbortController();
  active = controller;
  const timer = setTimeout(() => controller.abort(), 25000);
  aiBusy.set(true);
  aiError.set("");
  try {
    if (c.verifiedToken !== c.owner.token) await request(c, "/me", controller.signal);
    if (current(c)) await action(controller.signal);
  } catch {
    if (current(c)) aiError.set(t("ai.unavailable"));
  } finally {
    clearTimeout(timer);
    if (active === controller) {
      active = undefined;
      aiBusy.set(false);
    }
  }
}

export async function browseAI() {
  const c = chat;
  if (!c) return;
  aiBrowsing.set(true);
  aiRecent.set([]);
  await manage(c, async signal => {
    const data = await (await request(c, "/recent?limit=20", signal)).json();
    if (!current(c) || !aiBrowsing()) return;
    if (!Array.isArray(data.recent)) throw new Error();
    aiRecent.set(data.recent.filter((row: {id?: string}) => typeof row?.id === "string" && row.id)
      .map(({id, title}: {id: string; title?: string}) => ({id, title: typeof title === "string" ? title : ""})));
  });
}
export function closeHistory() {
  aiBrowsing.set(false);
  aiError.set("");
}

export async function selectAI(id: string) {
  const c = chat;
  if (!c || (id && !aiRecent().some(row => row.id === id))) return;
  await manage(c, async () => {
    if (id) await Storage.setItem(c.key, id);
    else await Storage.removeItem(c.key);
    if (!current(c)) return;
    clearThread();
    c.thread = id;
    c.ready = !id;
  });
  if (current(c) && !c.ready && !aiError()) await run(c);
}
export function newAI() { return selectAI(""); }

export async function stopAI(): Promise<void> {
  const c = chat, controller = active, turn = pending;
  if (!c || !controller || !turn || !current(c) || aiStopping()) return;
  aiStopping.set(true);
  aiProgress.set(t("ai.stopping"));
  aiError.set("");
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 10000);
  try {
    // The POST may still be in transit. Allow the receipt or the first SSE
    // frame to arrive before concluding that the stop could not be confirmed.
    for (const delay of [0, 300, 800]) {
      if (delay) await pause(delay, stop.signal);
      if (pending !== turn || turn.answer || stop.signal.aborted) return;
      try {
        await identify(c, turn, stop.signal);
        break;
      } catch (error) {
        if (!(error instanceof Missing || error instanceof Unavailable)) throw error;
      }
    }
    if (!turn.id || pending !== turn || turn.answer) return;
    const path = `${turnPath(c, turn)}/stop`;
    const result = await request(c, path, stop.signal, {}).then(r => r.json()).catch(() => null);
    if (result?.status === "stopped") finish(turn, t("ai.stopped"));
    while (pending === turn && !turn.answer && !stop.signal.aborted) {
      const state = await status(c, turn, stop.signal);
      if (state !== "stopping") break;
      await pause(500, stop.signal);
    }
  } catch {
    // Only a confirmed terminal status may close a live stream.
  } finally {
    clearTimeout(timer);
    if (active === controller && pending === turn) {
      if (turn.answer) controller.abort();
      else {
        aiStopping.set(false);
        aiProgress.set("");
        aiError.set(t("ai.stopFailed"));
      }
    }
  }
}
