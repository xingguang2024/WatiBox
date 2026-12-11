// The Wati REST transport. Paths are `/{tenantId}/api/...` on the API host,
// with a Bearer token; a 401 raises `UnauthorizedError` so the caller can
// refresh once and retry. Field names follow docs/api-map.md — everything the
// server sends is treated as optional and mapped defensively in live.ts.

import { t } from "./i18n";
import { saveSession, type Session } from "./session";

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

let session: Session | null = null;

export function setSession(next: Session | null): void {
  session = next;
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

async function request<T>(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: unknown,
  timeoutMs: number = REQUEST_TIMEOUT,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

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
    // An abort is ours, not the server's: say how long we waited.
    if (error instanceof Error && (error.name === "AbortError" || /abort/i.test(error.message))) {
      throw new TimeoutError(`${t("err.timeout")} (${Math.round(timeoutMs / 1000)}s)`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** POST /api/v1/accounts/refreshToken — keeps the same token until it expires. */
export async function refreshToken(): Promise<string | null> {
  if (!session) return null;

  const res = await fetch(endpoint("/api/v1/accounts/refreshToken"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.token}`,
    },
    body: "{}",
  });
  if (!res.ok) return null;

  const data = (await res.json()) as {
    profile?: { token?: string };
    token?: string;
    result?: { token?: string };
  };
  const next = data.profile?.token ?? data.token ?? data.result?.token ?? null;
  if (next) {
    session.token = next;
    session.expiresAt = Date.now() + 30 * 60_000;
    await saveSession(session);
  }
  return next;
}

/** Refreshes when the token is within 5 minutes of expiry (dev tokens live 30). */
export async function ensureFresh(): Promise<void> {
  if (!session?.expiresAt) return;
  if (Date.now() < session.expiresAt - 5 * 60_000) return;
  try {
    await refreshToken();
  } catch {
    // a failed refresh is not fatal: the next call's 401 retries once
  }
}

export function getProfile(): Promise<{ ok?: boolean; profile?: Record<string, unknown> }> {
  return request("POST", "/api/v1/accounts/auth/profile");
}

/** POST /api/v3/conversations/list — `pageSize` is 1..200. */
export function listConversations(pageSize = 50, continuationToken?: string, filterType = 0) {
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
  });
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
  });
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
export async function downloadMedia(fileName: string): Promise<string> {
  if (!session) throw new Error("no_session");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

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
    if (error instanceof Error && (error.name === "AbortError" || /abort/i.test(error.message))) {
      throw new TimeoutError(`${t("err.timeout")} (${Math.round(REQUEST_TIMEOUT / 1000)}s)`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
