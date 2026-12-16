// The Wati REST transport. Paths are `/{tenantId}/api/...` on the API host,
// with a Bearer token; a 401 raises `UnauthorizedError` so the caller can
// refresh once and retry. Field names follow docs/api-map.md — everything the
// server sends is treated as optional and mapped defensively in live.ts.

import { t } from "./i18n";
import { signal } from "nsh";
import { log, messageOf } from "./log";
import { isRefreshDue, saveSession, type Session } from "./session";

export class UnauthorizedError extends Error {}

/** No answer within the cap: the live API does take tens of seconds. */
export class TimeoutError extends Error {}
export class HttpError extends Error {
  status: number;
  constructor(status: number) {
    super(`http_${status}`);
    this.status = status;
  }
}

/** The caller went away before the answer (a newer list request, a closed thread). */
export class AbortedError extends Error {
  constructor() {
    super("aborted");
    this.name = "AbortError";
  }
}

/**
 * Raised when the token could not be refreshed: the session is over. `live.ts`
 * listens for it and takes the panel back to demo data, so the user sees the
 * connect sheet instead of a panel that looks connected and fails every write.
 */
export const sessionLost = signal("");

let session: Session | null = null;

export function setSession(next: Session | null): void {
  session = next;
  // A refresh in flight belongs to the session that started it.
  refreshing = null;
}

export function currentSession(): Session | null {
  return session;
}

export interface ConversationRow {
  id?: string;
  name?: string;
  text?: string;
  type?: string;
  lastUpdated?: string;
  lastMessageDate?: string;
  lastIncomingDate?: string;
  replyDeadline?: number | string;
  unreadCount?: number;
  avatar?: string;
  /** The picture on some payloads (`Message.avatarUrl`); same shape as `avatar`. */
  avatarUrl?: string;
  whatsappId?: string;
  displayId?: string;
  contactId?: string;
  /** Wati's ChannelType enum: 0 WhatsApp, 1 Instagram, 3 Messenger, 9 TikTok, 11 web chat. */
  channelType?: number | string;
  /** The real channel when the account serves several (WhatsApp + Instagram, …). */
  actualChannelType?: number;
  channelId?: string;
  ticket?: {
    id?: string;
    status?: number | string;
    assignedId?: string;
    assignedName?: string;
  };
}

export interface MessageRow {
  /** Wati's flattened template payload, on template messages. */
  template?: unknown;
  id?: string;
  text?: string;
  type?: string;
  time?: string;
  created?: string;
  /** The timeline sends `owner`; some payloads use `isOwner`. */
  owner?: boolean;
  isOwner?: boolean;
  timestamp?: string;
  statusString?: string;
  eventType?: string;
  /** A `broadcastMessage` (template) event carries its rendered copy here, not in `text`. */
  finalText?: string;
  /** Shared contacts (`type: contacts`), in WhatsApp's snake_case shape. */
  contacts?: unknown;
  /** `type: location`: the timeline forwards only the maps URL in `text`. */
  location?: { latitude?: number; longitude?: number } | null;
  /** Everyone's reactions: `{ from, isOwner, emoji, time }`. */
  reactions?: unknown;
  /** The message this one answers, in the event shape. */
  replySourceMessage?: unknown;
  isDeleted?: boolean;
  operatorName?: string;
  /** A template event's limited-time offer expiry, when it carries one. */
  limitedTimeOfferExpirationTime?: string | number;
  /** Whether the expiry is the event's own (the web's `limitedTimeOfferIsCustom`). */
  limitedTimeOfferIsCustom?: boolean;
  /** The event's resolved header media URL (the web's first choice for a template picture). */
  mediaHeaderLink?: string;
  /** The media handle the web reads: `/name` on the server, a URL for a channel's picture. */
  data?: string;
  /** A ticket event's copy (`eventType: ticket`). */
  eventDescription?: string;
  /** A private note (`eventType: privateNote`): its copy with names, and its author. */
  displayText?: string;
  authorName?: string;
  media?: {
    fileName?: string;
    mimeType?: string;
    id?: string;
    size?: number;
    caption?: string;
    /** Seconds, on a voice note the server measured it. */
    duration?: number;
  } | null;
  localMessageId?: string;
  status?: number | string;
  failedDetail?: string;
}

function endpoint(path: string): string {
  if (!session) throw new Error("no_session");
  return `${session.host}/${encodeURIComponent(session.tenantId)}${path}`;
}

/** The live API answers in 2s, 18s, then 3s: a fixed 20s cap failed a third of the time. */
const REQUEST_TIMEOUT = 45_000;
/** Writes should not sit as long as a slow read: the user pressed Send. */
const WRITE_TIMEOUT = 20_000;
/** The refresh endpoint is fast when it works; hanging is how it fails. */
const REFRESH_TIMEOUT = 15_000;

export interface RequestOptions {
  timeoutMs?: number;
  /** Cancels the request; rejects with `AbortedError`, which callers treat as "no answer". */
  signal?: AbortSignal | null;
}

function aborted(signal: AbortSignal | null | undefined): boolean {
  return Boolean(signal?.aborted);
}

async function request<T>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
  options: RequestOptions = {},
): Promise<T> {
  if (!session) throw new Error("no_session");
  if (aborted(options.signal)) throw new AbortedError();

  const timeoutMs = options.timeoutMs ?? (method === "GET" ? REQUEST_TIMEOUT : WRITE_TIMEOUT);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  options.signal?.addEventListener("abort", cancel);
  const timer = setTimeout(cancel, timeoutMs);
  const started = Date.now();

  try {
    const res = await fetch(endpoint(path), {
      method,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${session?.token ?? ""}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });

    if (res.status === 401) throw new UnauthorizedError("unauthorized");
    if (!res.ok) throw new HttpError(res.status);

    return (await res.json()) as T;
  } catch (error) {
    if (aborted(options.signal)) throw new AbortedError();
    // An abort is ours, not the server's: say how long we waited.
    if (error instanceof Error && (error.name === "AbortError" || /abort/i.test(error.message))) {
      log.warn("api", `${method} ${path} timed out`, `${Math.round(timeoutMs / 1000)}s`);
      throw new TimeoutError(`${t("err.timeout")} (${Math.round(timeoutMs / 1000)}s)`);
    }
    if (error instanceof UnauthorizedError || error instanceof HttpError) {
      log.info("api", `${method} ${path}`, `${error instanceof HttpError ? error.status : 401} in ${Date.now() - started}ms`);
    } else {
      log.error("api", `${method} ${path} failed`, error);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
  }
}

/**
 * The OIDC authority for this session's environment. The web app gets it
 * injected per deployment; a WatiBox session only knows its API host, and
 * the two come in pairs (dev auth with the dev API, prod with prod).
 */
function authorityOf(host: string): string {
  return /mt-dev|dev-/.test(host) ? "https://mt-dev-auth.watiapp.io" : "https://auth.wati.io";
}

/** How a refresh attempt ended: the session is over, or it may come back. */
export type RefreshOutcome = "ok" | "rejected" | "transient";

/**
 * POST {authority}/api/oauth/token — the OAuth refresh_token grant.
 *
 * This is how the web app renews (`doTokenRefresh` in wati-frontend-app):
 * the identity provider answers with a new access token *and* a rotated
 * refresh token, both written back. The tenant API's own `/refreshToken`
 * cannot revive a dead access token — it needs a live one — which is why
 * renewing from here failed exactly when it was needed.
 *
 * One refresh at a time: six parallel 401s must not become six rotations of
 * one refresh token (a rotated token used twice reads as theft to the IdP).
 */
let refreshing: Promise<RefreshOutcome> | null = null;

export async function refreshToken(): Promise<string | null> {
  const outcome = await refreshSession();
  return outcome === "ok" ? (session?.token ?? null) : null;
}

/** Renews the session, or says why not. `rejected` ends it; `transient` retries later. */
export async function refreshSession(): Promise<RefreshOutcome> {
  if (!session) return "rejected";
  if (refreshing) return refreshing;

  const owner = session;
  refreshing = (async (): Promise<RefreshOutcome> => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const outcome = await tryRefresh(owner);
      if (outcome !== "transient") return outcome;
      if (attempt < 2) await sleep(TRANSIENT_RETRY_MS[attempt] ?? 1000);
    }
    return "transient";
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

const TRANSIENT_RETRY_MS = [1000, 3000];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function tryRefresh(owner: Session): Promise<RefreshOutcome> {
  // With refresh material, the OIDC grant is the one that still works after
  // the access token has died. Without it (a pasted access token alone), the
  // tenant endpoint below can still renew while the token is alive — which
  // is why the panel renews ahead of expiry instead of waiting for a 401.
  if (owner.refreshToken) {
    const outcome = await oidcRefresh(owner);
    if (outcome !== "transient") return outcome;
  }
  return tenantRefresh(owner);
}

/** The tenant endpoint: a live access token exchanged for a new one. */
async function tenantRefresh(owner: Session): Promise<RefreshOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REFRESH_TIMEOUT);
  try {
    const res = await fetch(endpoint("/api/v1/accounts/refreshToken"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${owner.token}`,
      },
      body: "{}",
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as {
      profile?: { token?: string };
      token?: string;
      result?: { token?: string };
    } | null;
    const next = data?.profile?.token ?? data?.token ?? data?.result?.token ?? null;
    if (!res.ok || !next) {
      log.warn("session", "tenant refresh refused", res.status);
      return res.status === 401 ? "rejected" : "transient";
    }
    if (currentSession() !== owner) return "ok";
    owner.token = next;
    const issuedAt = Math.floor(Date.now() / 1000);
    owner.tokenIssuedAt = issuedAt;
    owner.expiresAt = jwtExpiryMs(next) ?? (issuedAt + 1800) * 1000;
    await saveSession(owner);
    log.info("session", "token refreshed (tenant)", owner.expiresAt ? new Date(owner.expiresAt).toISOString() : "");
    return "ok";
  } catch (error) {
    log.debug("session", "tenant refresh failed", error);
    return "transient";
  } finally {
    clearTimeout(timer);
  }
}

async function oidcRefresh(owner: Session): Promise<RefreshOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REFRESH_TIMEOUT);
  try {
    const body = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: owner.refreshToken ?? "",
      client_id: "web_client",
      scope: "openid api roles profile offline_access",
    });
    const res = await fetch(`${authorityOf(owner.host)}/api/oauth/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: body.toString(),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => null)) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
    } | null;

    if (!res.ok || !data?.access_token) {
      // An OAuth error body (invalid_grant, ...) means the refresh token itself
      // is dead: the session is over. Anything else is the network talking.
      if (data?.error) {
        log.warn("session", "refresh rejected", `${data.error} (${res.status})`);
        return "rejected";
      }
      log.warn("session", "refresh unavailable", res.status);
      return "transient";
    }

    // A disconnect or reconnect while the refresh was out: the tokens are for
    // a session nobody is using.
    if (currentSession() !== owner) return "ok";

    owner.token = data.access_token;
    if (data.refresh_token) owner.refreshToken = data.refresh_token;
    const issuedAt = Math.floor(Date.now() / 1000);
    owner.tokenIssuedAt = issuedAt;
    owner.expiresAt = data.expires_in ? (issuedAt + data.expires_in) * 1000 : jwtExpiryMs(data.access_token);
    await saveSession(owner);
    log.info("session", "token refreshed", owner.expiresAt ? new Date(owner.expiresAt).toISOString() : "");
    return "ok";
  } catch (error) {
    log.debug("session", "refresh attempt failed", error);
    return "transient";
  } finally {
    clearTimeout(timer);
  }
}

/** The `exp` claim of a JWT in milliseconds, or undefined when it is not one. */
function jwtExpiryMs(token: string): number | undefined {
  const parts = token.split(".");
  if (parts.length !== 3) return undefined;
  try {
    const payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = payload + "=".repeat((4 - (payload.length % 4)) % 4);
    const claims = JSON.parse(atob(padded)) as { exp?: number };
    return typeof claims.exp === "number" ? claims.exp * 1000 : undefined;
  } catch {
    return undefined;
  }
}

/** Refreshes when the token is due (see `isRefreshDue` in session.ts). */
export async function ensureFresh(): Promise<void> {
  if (!session || !isRefreshDue(session)) return;
  try {
    await refreshSession();
  } catch {
    // a failed refresh is not fatal here: the next call's 401 retries once
  }
}

export function getProfile(): Promise<{ ok?: boolean; profile?: Record<string, unknown> }> {
  return request("POST", "/api/v1/accounts/auth/profile");
}

/** POST /api/v3/conversations/list — `pageSize` is 1..200. */
export function listConversations(
  pageSize = 50,
  continuationToken?: string,
  filterType = 0,
  options: RequestOptions = {},
) {
  return request<{
    conversations?: ConversationRow[];
    result?: ConversationRow[];
    continuationToken?: string;
    unavailableConversationCount?: number;
  }>("POST", "/api/v3/conversations/list", {
    // Both are [Required] on ConversationFilterModelV3; `filterType` 0 is all chats.
    overallCondition: { conditions: [{ type: "filterType", filterType }] },
    subConditions: [],
    pageSize,
    continuationToken,
    olderFirst: false,
  }, options);
}

/** POST /api/v1/conversations/getbyconversation/{id} — reading it clears unread. */
export function listMessages(conversationId: string, lastId?: string, pageSize = 30) {
  return request<{
    ok?: boolean;
    result?: { items?: MessageRow[]; lastId?: string; hasNextPage?: boolean } | MessageRow[];
  }>("POST", `/api/v1/conversations/getbyconversation/${encodeURIComponent(conversationId)}`, {
    pageSize,
    lastId,
    includePrivateNotes: true,
    sourcePage: "Inbox",
  });
}

/** POST /api/v1/conversations/whatsapp/sendMessage — `localMessageId` is the idempotency key. */
export function sendText(
  conversationId: string,
  text: string,
  localMessageId: string,
  replyTo?: string,
) {
  return request<{ ok?: boolean; result?: MessageRow }>(
    "POST",
    "/api/v1/conversations/whatsapp/sendMessage?sourceType=desktop",
    {
      id: conversationId,
      text,
      type: "text",
      localMessageId,
      time: String(Date.now()),
      ...(replyTo ? { replyContextId: replyTo } : {}),
    },
  );
}

/** `sendMessage` with an inline attachment (base64, ≤ 8MB). */
export function sendFile(
  conversationId: string,
  file: { name: string; mime: string; data: string; size: number; type: string },
  localMessageId: string,
) {
  return request<{ ok?: boolean; result?: MessageRow }>(
    "POST",
    "/api/v1/conversations/whatsapp/sendMessage?sourceType=desktop",
    {
      id: conversationId,
      type: file.type,
      localMessageId,
      time: String(Date.now()),
      media: {
        data: file.data,
        mimeType: file.mime,
        fileName: file.name,
        size: file.size,
      },
    },
  );
}

/** POST /api/v1/ticket/close/{ticketId} */
export function ticketClose(ticketId: string) {
  return request<{ ok?: boolean; ticket?: Record<string, unknown> }>(
    "POST",
    `/api/v1/ticket/close/${encodeURIComponent(ticketId)}`,
  );
}

/** POST /api/v1/ticket/pending/{ticketId} */
export function ticketPending(ticketId: string) {
  return request<{ ok?: boolean; ticket?: Record<string, unknown> }>(
    "POST",
    `/api/v1/ticket/pending/${encodeURIComponent(ticketId)}`,
  );
}

/** POST /api/v1/ticket/assign?agentId= — the body carries the ticket's id. */
export function assignTicket(ticketId: string, agentId: string) {
  return request<{ ok?: boolean; ticket?: Record<string, unknown> }>(
    "POST",
    `/api/v1/ticket/assign?agentId=${encodeURIComponent(agentId)}`,
    { id: ticketId },
  );
}

/** GET /api/v1/contacts/{id}?ChannelId= — the customer behind a conversation. */
export function getContact(contactId: string, channelId?: string) {
  const query = channelId ? `?ChannelId=${encodeURIComponent(channelId)}` : "";
  return request<{ ok?: boolean; result?: Record<string, unknown> }>(
    "GET",
    `/api/v1/contacts/${encodeURIComponent(contactId)}${query}`,
  );
}

/** GET /api/v1/operators — the members a ticket can be assigned to. */
export function listOperators() {
  return request<{ ok?: boolean; result?: unknown[] }>("GET", "/api/v1/operators");
}

/** POST /api/v1/conversations/resetConversationUnreadCount */
/** POST /api/v1/conversations/createNewMessageByIdentifier — how a template is sent. */
export function sendTemplate(body: Record<string, unknown>, channelId?: string) {
  const query = channelId ? `?ChannelId=${encodeURIComponent(channelId)}` : "";
  return request<{ ok?: boolean; result?: MessageRow; error?: string }>(
    "POST",
    `/api/v1/conversations/createNewMessageByIdentifier${query}`,
    body,
  );
}

/** POST /api/v3/conversations/count — how many conversations a filter holds. */
export function countConversations(filterType: number) {
  return request<{ count?: number }>("POST", "/api/v3/conversations/count", {
    overallCondition: { conditions: [{ type: "filterType", filterType }] },
    subConditions: [],
  });
}

/** GET /api/v1/templates — the account's WhatsApp templates. */
export function listTemplates() {
  return request<{ ok?: boolean; result?: unknown[]; templates?: unknown[] }>(
    "GET",
    "/api/v1/templates",
  );
}

export function markRead(conversationId: string) {
  return request<{ ok?: boolean }>("POST", "/api/v1/conversations/resetConversationUnreadCount", {
    conversationId,
  });
}

/** POST /api/v3/conversations/search/list — the same filters as the list, plus a query. */
export function searchConversations(
  searchString: string,
  filterType = 0,
  filterChannelIds: string[] = [],
  continuationToken?: string,
  options: RequestOptions = {},
) {
  return request<{
    conversations?: ConversationRow[];
    result?: ConversationRow[];
    continuationToken?: string;
  }>("POST", "/api/v3/conversations/search/list", {
    overallCondition: { conditions: [{ type: "filterType", filterType }] },
    subConditions: [],
    // [Required], and an empty list matches NOTHING (verified live): it is a
    // filter, not "all channels". Callers pass the ids they know.
    filterChannelIds,
    searchString,
    pageSize: 30,
    continuationToken,
    olderFirst: false,
  }, options);
}

/** POST /api/v1/replies — the saved replies, paged like everything else. */
export function listReplies() {
  return request<{ result?: unknown; replies?: unknown }>("POST", "/api/v1/replies", {
    pageSize: 100,
    olderFirst: false,
  });
}

/** GET /api/v1/tags/{conversationId} — the tags on one conversation. */
export function conversationTags(conversationId: string) {
  return request<{ result?: unknown; tags?: unknown[] }>(
    "GET",
    `/api/v1/tags/${encodeURIComponent(conversationId)}`,
  );
}

/** POST /api/v1/tags/create — `{tagName, conversationId}`. */
export function createTag(tagName: string, conversationId: string) {
  return request<{ ok?: boolean; result?: { id?: string; name?: string } }>(
    "POST",
    "/api/v1/tags/create",
    { tagName, conversationId },
  );
}

/** DELETE /api/v1/tags/delete?id=&conversationId= — removing takes both ids. */
export function deleteTag(tagId: string, conversationId: string) {
  return request<{ ok?: boolean }>(
    "DELETE",
    `/api/v1/tags/delete?id=${encodeURIComponent(tagId)}&conversationId=${encodeURIComponent(conversationId)}`,
  );
}

/** POST /api/v1/conversations/whatsapp/sendReaction?ChannelId= — an empty `emoji` removes it. */
export function sendReaction(
  body: {
    emoji: string;
    messageId: string;
    conversationId: string;
    waId?: string | null;
    from?: unknown;
    isOwner?: boolean;
  },
  channelId?: string | null,
) {
  const query = channelId ? `?ChannelId=${encodeURIComponent(channelId)}` : "";
  return request<{ ok?: boolean }>(
    "POST",
    `/api/v1/conversations/whatsapp/sendReaction${query}`,
    { ...body, isOwner: body.isOwner ?? true },
  );
}

/** POST /api/v1/conversations/whatsapp/resendFailedMessage?messageId= */
export function resendMessage(messageId: string) {
  return request<{ ok?: boolean }>(
    "POST",
    `/api/v1/conversations/whatsapp/resendFailedMessage?messageId=${encodeURIComponent(messageId)}`,
  );
}

/** GET /api/file/download?fileName= — the bytes of an attachment, base64. */
export async function downloadMedia(fileName: string, options: RequestOptions = {}): Promise<string> {
  if (!session) throw new Error("no_session");
  if (aborted(options.signal)) throw new AbortedError();

  const controller = new AbortController();
  const cancel = () => controller.abort();
  options.signal?.addEventListener("abort", cancel);
  const timer = setTimeout(cancel, options.timeoutMs ?? REQUEST_TIMEOUT);

  try {
    const res = await fetch(
      `${endpoint("/api/file/download")}?fileName=${encodeURIComponent(fileName)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${session.token}` },
        signal: controller.signal,
      },
    );
    if (res.status === 401) throw new UnauthorizedError("unauthorized");
    if (!res.ok) throw new HttpError(res.status);
    return Buffer.from(await res.arrayBuffer()).toString("base64");
  } catch (error) {
    if (aborted(options.signal)) throw new AbortedError();
    if (error instanceof Error && (error.name === "AbortError" || /abort/i.test(error.message))) {
      throw new TimeoutError(`${t("err.timeout")} (${Math.round((options.timeoutMs ?? REQUEST_TIMEOUT) / 1000)}s)`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", cancel);
  }
}
