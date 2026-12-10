// Bridges Wati's REST payloads into the panel's model, and back: hydrate the
// channel list, open a thread, send a message.
//
// Everything here is defensive about field shapes: the API is an internal UI
// contract (docs/api-map.md), so a missing or renamed field degrades to a
// placeholder instead of throwing.

import { t } from "./i18n";
import { signal } from "nsh";
import * as api from "./api";
import { TimeoutError, UnauthorizedError } from "./api";
import {
  appendChannels,
  appendLocal,
  filter,
  backToList,
  channels,
  draft,
  listError,
  listLoading,
  live as liveMode,
  markFailed,
  mergeChannels,
  patchChannel,
  replaceChannels,
  selectedId,
  setMessages,
  settle,
} from "./state";
import type { Session } from "./session";
import { demoTemplates, normalizeTemplate, type TemplateSummary } from "./templates";
import { onSignalR, signalrConnected, startSignalR, stopSignalR } from "./signalr";
import type { VoiceTake } from "./voice";
import { remember, uriOf } from "./media";
import { mimeFor } from "./files";
import { CHANNEL_LABEL } from "./types";
import type { Channel, ChannelType, ChatStatus, Message, MessageState, TemplateData } from "./types";

const HOUR = 60 * 60_000;

const TYPE_LABEL: Record<string, string> = {
  image: "[图片]",
  sticker: "[贴纸]",
  video: "[视频]",
  audio: "[音频]",
  voice: "[语音]",
  document: "[文件]",
  location: "[位置]",
  contacts: "[联系人]",
  template: "[模板]",
  broadcast: "[模板]",
  interactive: "[按钮消息]",
  call: "[通话]",
};

export function toMs(value?: string | number | null): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "number") return value < 1e12 ? value * 1000 : value;
  const n = Number(value);
  if (!Number.isNaN(n)) return n < 1e12 ? n * 1000 : n;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function hueOf(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 360;
  return h;
}

function toStatus(value?: number | string): ChatStatus {
  if (typeof value === "string") {
    const s = value.toUpperCase();
    if (s === "CLOSED" || s === "SOLVED") return "solved";
    if (s === "PENDING") return "pending";
    return "open";
  }
  if (value === 2) return "solved";
  if (value === 3) return "pending";
  return "open";
}

function toMessageState(value?: number | string): MessageState {
  if (typeof value === "string") {
    const s = value.toUpperCase();
    if (s === "FAILED") return "failed";
    if (s === "SENT") return "sent";
    if (s === "DELIVERED") return "delivered";
    if (s === "READ") return "read";
    return "pending";
  }
  switch (value) {
    case 0:
      return "failed";
    case 1:
      return "sent";
    case 3:
      return "delivered";
    case 4:
      return "read";
    default:
      return "pending";
  }
}

/** Wati's ChannelType enum → what the badge shows. */
const CHANNEL_BY_CODE: Record<number, ChannelType> = {
  0: "whatsapp",
  1: "instagram",
  3: "messenger",
  7: "rcs",
  9: "tiktok",
  11: "webchat",
};

function toChannelType(row: api.ConversationRow): ChannelType {
  // `actualChannelType` wins: a WhatsApp + Instagram account names the real one.
  const code = row.actualChannelType ?? row.channelType;
  if (typeof code === "number" && CHANNEL_BY_CODE[code]) return CHANNEL_BY_CODE[code];
  if (typeof code === "string" && code in CHANNEL_LABEL) return code as ChannelType;
  return "whatsapp";
}

export function toChannel(row: api.ConversationRow): Channel {
  const id = String(row.id ?? "");
  const name = row.name?.trim() || row.whatsappId || "未命名";
  const lastAt =
    toMs(row.lastMessageDate) ?? toMs(row.lastUpdated) ?? Date.now();
  const incoming = toMs(row.lastIncomingDate);

  const preview: Message = {
    id: `preview_${id}`,
    text: (row.text ?? "").trim() || TYPE_LABEL[row.type ?? ""] || "…",
    at: lastAt,
    mine: false,
  };

  return {
    id,
    name,
    handle: row.whatsappId ?? row.displayId ?? "",
    hue: hueOf(name),
    type: toChannelType(row),
    status: toStatus(row.ticket?.status),
    unread: row.unreadCount ?? 0,
    // replyDeadline (epoch seconds) is the server's own 24h-window close.
    windowClosesAt: toMs(row.replyDeadline) ?? (incoming ?? Date.now()) + 24 * HOUR,
    contactId: row.contactId,
    ticketId: row.ticket?.id,
    assigneeName: row.ticket?.assignedName,
    waid: row.whatsappId,
    channelId: row.channelId,
    messages: [preview],
  };
}

export function toMessage(row: api.MessageRow): Message {
  // The timeline sends `timestamp` (seconds) and `owner`; older payloads used
  // `time` / `isOwner`, and ext/v3 uses `created` / `final_text`.
  const at = toMs(row.timestamp) ?? toMs(row.time) ?? toMs(row.created) ?? Date.now();
  const template = toTemplate(row.template);
  const body = (row.text ?? "").trim() || template?.body?.trim() || "";
  const kind = (row.type ?? "").toLowerCase();
  const media = row.media ?? undefined;
  const fileName = media?.fileName ?? undefined;
  const fallback = fileName
    ? `${TYPE_LABEL[row.type ?? ""] ?? "[附件]"} · ${fileName}`
    : TYPE_LABEL[row.type ?? ""] || "[消息]";

  return {
    id: String(row.id ?? row.localMessageId ?? `m_${at}`),
    text: body || fallback,
    at,
    mine: row.owner === true || row.isOwner === true,
    state: toMessageState(row.statusString ?? row.status),
    kind: "text",
    template,
    // The timeline only names the bytes (`media.fileName`); the file endpoints
    // take that name, so the card fetches them the first time it is opened.
    voice: isVoiceKind(kind)
      ? { seconds: media?.duration ?? 0, size: media?.size ?? 0, fileName }
      : undefined,
    image: isImageKind(kind) ? { fileName } : undefined,
    file: isFileKind(kind)
      ? {
          name: fileName ?? row.text?.trim() ?? "attachment",
          size: media?.size ?? 0,
          mime: media?.mimeType ?? mimeFor(fileName ?? ""),
          fileName,
        }
      : undefined,
  };
}

/** A voice note (`voice`) or an audio file WhatsApp calls `audio`. */
function isVoiceKind(kind: string): boolean {
  return kind === "voice" || kind === "audio";
}

function isImageKind(kind: string): boolean {
  return kind === "image" || kind === "sticker";
}

function isFileKind(kind: string): boolean {
  return kind === "document" || kind === "video";
}

/** The template payload is an internal shape; keep only what the card draws. */
function toTemplate(raw: unknown): TemplateData | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const source = raw as Record<string, unknown>;
  const body = typeof source.body === "string" ? source.body : undefined;
  const header = source.header as TemplateData["header"] | undefined;
  const buttons = Array.isArray(source.buttons) ? (source.buttons as TemplateData["buttons"]) : undefined;
  const carousel = Array.isArray(source.carouselCards)
    ? (source.carouselCards as TemplateData["carouselCards"])
    : undefined;
  const products = Array.isArray(source.products)
    ? (source.products as TemplateData["products"])
    : Array.isArray(source.catalogProducts)
      ? (source.catalogProducts as TemplateData["products"])
      : undefined;
  const order = isObject(source.order)
    ? (source.order as TemplateData["order"])
    : isObject(source.orderDetails)
      ? (source.orderDetails as TemplateData["order"])
      : undefined;
  const offer = isObject(source.limitedTimeOffer)
    ? (source.limitedTimeOffer as TemplateData["limitedTimeOffer"])
    : undefined;

  if (!body && !header && !buttons && !carousel && !products && !order) return undefined;

  return {
    name: typeof source.name === "string" ? source.name : undefined,
    header,
    body,
    footer: typeof source.footer === "string" ? source.footer : undefined,
    buttons,
    carouselCards: carousel,
    products,
    order,
    limitedTimeOffer: offer,
    flow: isObject(source.flow) ? (source.flow as TemplateData["flow"]) : undefined,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function withAuth<T>(fn: () => Promise<T>): Promise<T> {
  try {
    await api.ensureFresh();
    return await fn();
  } catch (error) {
    if (!(error instanceof UnauthorizedError)) throw error;
    const token = await api.refreshToken();
    if (!token) throw new Error(t("err.expired"));
    return await fn();
  }
}

/** Events that change what the panel shows; anything else is ignored. */
const LIVE_EVENTS = new Set([
  "sendTextMessage",
  "sendTextMessageBatched",
  "messageFromOperator",
  "updatingConversation",
  "updatingConversationList",
  "updatingOperatorMessageStatus",
  "NewChatNotification",
  "NewChatAssigned",
  "NewChatAssignedTeam",
  "chatUnassignedFromOperator",
  "ChatUnassignedFromTeam",
  "addConvToAssignedToMeList",
  "removeConvFromAssignedToMeList",
  "deleteConversation",
  "blockConversation",
  "TagListUpdated",
  "PrivateNoteCreated",
  "privateNoteCreated",
]);

let refreshTimer: number | undefined;
let unsubscribe: (() => void) | null = null;

/** One refresh per burst: the list always, the open thread when it is named. */
function markDirty(args: unknown[]): void {
  if (refreshTimer !== undefined) return;

  const open = selectedId();
  let touchesOpen = false;
  if (open) {
    try {
      touchesOpen = JSON.stringify(args).includes(open);
    } catch {
      touchesOpen = false;
    }
  }

  refreshTimer = setTimeout(() => {
    refreshTimer = undefined;
    refreshList().catch(() => {});
    if (touchesOpen && open) openThread(open).catch(() => {});
  }, 600);
}

async function onAuthLost(): Promise<void> {
  const token = await api.refreshToken();
  const session = api.currentSession();
  if (token && session) {
    startSignalR({ host: session.host, tenantId: session.tenantId, token });
  } else {
    stopSignalR();
  }
}

function subscribe(): void {
  if (unsubscribe) return;
  unsubscribe = onSignalR((target, args) => {
    if (target === "AuthError" || target === "logout") {
      void onAuthLost();
      return;
    }
    if (LIVE_EVENTS.has(target)) markDirty(args);
  });
}

/** Loads the first page and switches the panel from demo data to live data. */
/** Everything that belongs to one session, dropped when it starts or ends. */
function resetSessionState(): void {
  hasOlder.set(false);
  listToken.set(null);
  searchHits.set(null);
  searching.set(false);
  quote.set(null);
  replies.set([]);
  tags.set([]);
}

export async function connect(session: Session): Promise<number | null> {
  resetSessionState();
  api.setSession(session);

  // `conversations/list` swings between 2s and over a minute on the live
  // deployment, so the session is proved with `auth/profile` (0.3s) and the
  // list arrives behind it; the panel shows that it is loading.
  await withAuth(() => api.getProfile());

  // The demo rows stand in for a list; once the session is real they have to
  // go, or the panel looks connected while showing made-up conversations.
  replaceChannels([]);

  selectedId.set(null);
  backToList();
  liveMode.set(true);
  subscribe();
  startSignalR({ host: session.host, tenantId: session.tenantId, token: session.token });

  void loadFirstPage();
  return null;
}

/** The first page, retried once: a timeout here is the API being slow, not down. */
export async function loadFirstPage(): Promise<void> {
  listLoading.set(true);
  listError.set("");

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await withAuth(() => api.listConversations(60, undefined, filter()));
      const rows = res.conversations ?? res.result ?? [];
      replaceChannels(rows.map(toChannel));
      listToken.set(res.continuationToken ?? null);
      listLoading.set(false);
      return;
    } catch (error) {
      const timeout = error instanceof TimeoutError;
      if (!timeout || attempt === 1) {
        listError.set(error instanceof Error ? error.message : String(error));
        listLoading.set(false);
        return;
      }
    }
  }
}

/** Guards the poll: a 45s read plus a 20s poll timer would otherwise stack. */
let refreshing = false;

export async function refreshList(): Promise<void> {
  // The first page has its own retry; a poll while it runs would double the load.
  if (!liveMode() || refreshing || listLoading()) return;
  refreshing = true;
  try {
    const res = await withAuth(() => api.listConversations(60, undefined, filter()));
    const rows = res.conversations ?? res.result ?? [];
    if (rows.length === 0 && channels().length > 0) return; // a gated filter returns empty, not "no chats"
    listToken.set(res.continuationToken ?? null);
    mergeChannels(rows.map(toChannel));
    if (listError()) listError.set("");
  } finally {
    refreshing = false;
  }
}

/** Fetches the thread; the endpoint also clears the conversation's unread. */
export async function openThread(channelId: string): Promise<void> {
  if (!liveMode()) return;
  const res = await withAuth(() => api.listMessages(channelId, undefined, 40));
  const payload = res.result;
  const rows = Array.isArray(payload) ? payload : (payload?.items ?? []);
  const messages = rows.map(toMessage).sort((a, b) => a.at - b.at);
  setMessages(channelId, messages);
  patchChannel(channelId, (c) => ({ ...c, unread: 0 }));
  // A full first page means there is probably another one behind it.
  hasOlder.set(messages.length >= 40);
}

export async function sendLive(text: string): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;

  const localId = appendLocal(channel.id, text);
  const answering = quote();
  draft.set("");
  clearQuote();

  try {
    const res = await withAuth(() => api.sendText(channel.id, text, localId, answering?.id));
    settle(channel.id, localId, { id: res.result?.id ?? localId, state: "sent" });
  } catch {
    markFailed(channel.id, localId);
  }
}

/** One count request per chip; a gated filter comes back as 0. */
export async function loadCounts(filters: number[]): Promise<Record<number, number>> {
  const entries = await Promise.all(
    filters.map(async (id) => {
      try {
        const res = await withAuth(() => api.countConversations(id));
        return [id, res.count ?? 0] as const;
      } catch {
        return [id, 0] as const;
      }
    }),
  );
  return Object.fromEntries(entries);
}

/** The account's templates, or the demo set before a session is connected. */
export async function loadTemplates(): Promise<TemplateSummary[]> {
  if (!liveMode()) return demoTemplates;

  const res = await withAuth(() => api.listTemplates());
  const rows = res.result ?? res.templates ?? [];
  const templates = rows
    .map(normalizeTemplate)
    .filter((template): template is TemplateSummary => template !== null);

  return templates.length > 0 ? templates : demoTemplates;
}

/** Sends a template and shows it at once, like a normal message. */
export async function sendTemplateWith(
  template: TemplateSummary,
  values: Record<string, string>,
): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;

  const localId = `local_${Date.now().toString(36)}`;
  const body = fillTemplateBody(template, values);

  patchChannel(channel.id, (c) => ({
    ...c,
    messages: [
      ...c.messages,
      {
        id: localId,
        text: body,
        at: Date.now(),
        mine: true,
        state: "pending" as const,
        kind: "text" as const,
        template: {
          ...template.template,
          body,
          header: template.template.header
            ? { ...template.template.header, text: template.template.header.text }
            : undefined,
        },
      },
    ],
  }));

  const parameters = Object.entries(values).map(([name, value]) => ({ name, value }));

  try {
    await withAuth(() =>
      api.sendTemplate(
        {
          bsuid: "",
          channelId: channel.channelId ?? null,
          waid: channel.waid ?? "",
          phone_number: channel.waid ?? "",
          contact_id: channel.contactId ?? null,
          template_name: template.id,
          broadcast_name: `${template.id}_${Date.now()}`,
          parameters: JSON.stringify(parameters),
          localMessageId: localId,
        },
        channel.channelId,
      ),
    );
    settle(channel.id, localId, { state: "sent" });
  } catch {
    markFailed(channel.id, localId);
  }
}

function fillTemplateBody(template: TemplateSummary, values: Record<string, string>): string {
  return template.body.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (whole, name: string) => {
    const value = values[name];
    return value && value.trim() ? value : whole;
  });
}

function typeFor(mime: string): "image" | "video" | "audio" | "document" {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "document";
}

/** Sends base64 file bytes inline. 8MB is the practical ceiling for that. */
export async function sendFileData(
  name: string,
  mime: string,
  data: string,
  size: number,
): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;
  if (size > 8 * 1024 * 1024) {
    throw new Error(`文件 ${(size / 1024 / 1024).toFixed(1)}MB，超过 8MB 上限`);
  }

  const localId = `local_${Date.now().toString(36)}`;
  // Keep our own bytes: the card opens them without a round trip.
  const fileName = `${Date.now().toString(36)}-${name}`;
  remember(fileName, data);
  const meta = { name, size, mime, fileName };

  patchChannel(channel.id, (c) => ({
    ...c,
    messages: [
      ...c.messages,
      { id: localId, text: name, at: Date.now(), mine: true, state: "pending" as const, kind: "text" as const, file: meta },
    ],
  }));

  try {
    await withAuth(() =>
      api.sendFile(channel.id, { name, mime, data, size, type: typeFor(mime) }, localId),
    );
    settle(channel.id, localId, { state: "sent" });
  } catch {
    markFailed(channel.id, localId);
  }
}

/** A file picked with the system dialog. */
export async function sendFileWith(file: File, name: string, mime: string): Promise<void> {
  if (file.size > 8 * 1024 * 1024) {
    throw new Error(`文件 ${(file.size / 1024 / 1024).toFixed(1)}MB，超过 8MB 上限`);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  await sendFileData(name, mime, Buffer.from(bytes).toString("base64"), file.size);
}

/** Sends a recorded voice note. WhatsApp voice notes are ogg/opus; this is
 * AAC (m4a), so it goes as an audio file until we encode it. */
export async function sendVoice(take: VoiceTake): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;

  const localId = `local_${Date.now().toString(36)}`;
  // Keep our own bytes so the note plays back here, not only in WhatsApp.
  const fileName = `voice-note-${Date.now().toString(36)}.m4a`;
  remember(fileName, take.data);
  patchChannel(channel.id, (c) => ({
    ...c,
    messages: [
      ...c.messages,
      {
        id: localId,
        text: "语音",
        at: Date.now(),
        mine: true,
        state: "pending" as const,
        kind: "text" as const,
        voice: { seconds: take.seconds, size: take.size, uri: uriOf(fileName), fileName },
      },
    ],
  }));

  try {
    await withAuth(() =>
      api.sendFile(
        channel.id,
        { name: "voice-note.m4a", mime: "audio/mp4", data: take.data, size: take.size, type: "audio" },
        localId,
      ),
    );
    settle(channel.id, localId, { state: "sent" });
  } catch {
    markFailed(channel.id, localId);
  }
}

export interface ContactCard {
  name: string;
  phone: string;
  attributes: { label: string; value: string }[];
}

/** The open conversation's contact; in demo it is built from the channel. */
export async function loadContact(): Promise<ContactCard> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return { name: "", phone: "", attributes: [] };

  if (!liveMode() || !channel.contactId) {
    return {
      name: channel.name,
      phone: channel.handle,
      attributes: [
        { label: "plan", value: "Pro · annual" },
        { label: "city", value: channel.type === "whatsapp" ? "Lisbon" : "—" },
        { label: "language", value: "pt-BR" },
        { label: "channel", value: channel.type },
        { label: "status", value: channel.status },
      ],
    };
  }

  const res = await withAuth(() => api.getContact(channel.contactId!, channel.channelId));
  const row = (res.result ?? {}) as Record<string, unknown>;

  const name =
    [row.firstName, row.lastName].filter((part) => typeof part === "string" && part).join(" ") ||
    String(row.name ?? channel.name);
  const phone = String(row.phone ?? row.wAid ?? channel.waid ?? channel.handle ?? "");

  const raw = Array.isArray(row.customParams) ? (row.customParams as Record<string, unknown>[]) : [];
  const attributes = raw
    .filter((item) => typeof item.name === "string" && item.name)
    .map((item) => ({
      label: String(item.name),
      value: String(item.value ?? item.displayValue ?? ""),
    }));

  return { name, phone, attributes };
}

export interface Operator {
  id: string;
  name: string;
}

/** Members a ticket can go to; the payload is mapped defensively. */
export async function loadOperators(): Promise<Operator[]> {
  if (!liveMode()) {
    return [
      { id: "me", name: "我（演示）" },
      { id: "ops", name: "Ravi · 主管（演示）" },
    ];
  }

  const res = await withAuth(() => api.listOperators());
  const rows = (res.result ?? []) as Record<string, unknown>[];
  return rows
    .map((row) => {
      const id = String(row.id ?? row.operatorId ?? row.userId ?? "");
      const name =
        [row.firstName, row.lastName].filter(Boolean).join(" ") ||
        String(row.fullName ?? row.name ?? row.email ?? "");
      return { id, name: name || id };
    })
    .filter((operator) => operator.id.length > 0);
}

/** Closes the open conversation's ticket. */
export async function closeCurrent(): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;
  if (!liveMode() || !channel.ticketId) {
    patchChannel(channel.id, (c) => ({ ...c, status: "solved" }));
    return;
  }
  await withAuth(() => api.ticketClose(channel.ticketId!));
  patchChannel(channel.id, (c) => ({ ...c, status: "solved" }));
}

/** Moves the open conversation's ticket to pending. */
export async function pendCurrent(): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;
  if (!liveMode() || !channel.ticketId) {
    patchChannel(channel.id, (c) => ({ ...c, status: "pending" }));
    return;
  }
  await withAuth(() => api.ticketPending(channel.ticketId!));
  patchChannel(channel.id, (c) => ({ ...c, status: "pending" }));
}

/** Assigns the open conversation's ticket to a member. */
export async function assignCurrent(agentId: string, name: string): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;
  if (!liveMode() || !channel.ticketId) {
    patchChannel(channel.id, (c) => ({ ...c, assigneeName: name }));
    return;
  }
  await withAuth(() => api.assignTicket(channel.ticketId!, agentId));
  patchChannel(channel.id, (c) => ({ ...c, assigneeName: name }));
}

export function disconnect(): void {
  stopSignalR();
  resetSessionState();
  api.setSession(null);
  liveMode.set(false);
  selectedId.set(null);
  backToList();
}

// ---- pages ---------------------------------------------------------------

/** Whether the open thread has messages older than the ones we hold. */
export const hasOlder = signal(false);
/** A page of history is on its way: the thread shows it and ignores scroll. */
export const loadingOlder = signal(false);
/** The list's next page, when the server gave us one. */
export const listToken = signal<string | null>(null);

/** Prepends the next page of the open thread. */
export async function loadOlder(): Promise<void> {
  if (loadingOlder()) return;
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;
  if (!liveMode()) {
    // Demo: a few pages of earlier messages, so the scroll can be tried out.
    const page = Math.floor(channel.messages.filter((m) => m.id.startsWith("older_")).length / 3) + 1;
    if (page > 3) {
      hasOlder.set(false);
      return;
    }
    const first = channel.messages[0];
    const words = [
      "Claro, pode mandar por aqui.",
      "Já resolvi, obrigado!",
      "Qualquer coisa estou por aqui.",
    ][page - 1];
    const older = [0, 1, 2].map((index) => ({
      id: `older_${page}_${index}`,
      text: words,
      at: (first?.at ?? Date.now()) - (index + 1) * HOUR,
      mine: false,
      kind: "text" as const,
    }));
    patchChannel(channel.id, (c) => ({ ...c, messages: [...older, ...c.messages] }));
    hasOlder.set(page < 3);
    return;
  }

  const first = channel.messages.find((m) => !m.id.startsWith("preview_") && !m.id.startsWith("local_"));
  if (!first) {
    hasOlder.set(false);
    return;
  }

  loadingOlder.set(true);
  try {
    const res = await withAuth(() => api.listMessages(channel.id, first.id, 30));
    const payload = res.result;
    const rows = Array.isArray(payload) ? payload : (payload?.items ?? []);
    const older = rows.map(toMessage).filter((m) => !channel.messages.some((c) => c.id === m.id));
    hasOlder.set(older.length >= 30);

    if (older.length > 0) {
      patchChannel(channel.id, (c) => ({
        ...c,
        messages: [...older.sort((a, b) => a.at - b.at), ...c.messages],
      }));
    }
  } finally {
    loadingOlder.set(false);
  }
}

/** Appends the list's next page. */
export async function loadMoreList(): Promise<void> {
  const token = listToken();
  if (!liveMode() || !token) return;
  const res = await withAuth(() => api.listConversations(60, token, filter()));
  const rows = res.conversations ?? res.result ?? [];
  listToken.set(res.continuationToken ?? null);
  // Not `mergeChannels`: that replaces the list, which would drop page one.
  if (rows.length > 0) appendChannels(rows.map(toChannel));
}

// ---- search --------------------------------------------------------------

/** Non-null once a search ran: the hits to show instead of the list. */
export const searchHits = signal<Channel[] | null>(null);
export const searching = signal(false);
const needle = (q: string) => q.trim().toLowerCase();

/** The channels the loaded conversations belong to — search filters by them. */
export function knownChannelIds(): string[] {
  const ids = new Set<string>();
  for (const channel of channels()) {
    if (channel.channelId) ids.add(channel.channelId);
  }
  return [...ids];
}

/** Server search, with a local filter as the fallback. */
export async function runSearch(query: string): Promise<void> {
  const q = needle(query);
  if (!q) {
    searchHits.set(null);
    return;
  }

  const local = () =>
    channels().filter(
      (c) => c.name.toLowerCase().includes(q) || (c.handle ?? "").toLowerCase().includes(q),
    );

  if (!liveMode()) {
    searchHits.set(local());
    return;
  }

  // Without channel ids the server returns nothing at all, so skip the round trip.
  const channelIds = knownChannelIds();
  if (channelIds.length === 0) {
    searchHits.set(local());
    return;
  }

  searching.set(true);
  try {
    const res = await withAuth(() => api.searchConversations(q, filter(), channelIds));
    const rows = res.conversations ?? res.result ?? [];
    searchHits.set(rows.length > 0 ? rows.map(toChannel) : local());
  } catch {
    searchHits.set(local());
  } finally {
    searching.set(false);
  }
}

export function clearSearch(): void {
  searchHits.set(null);
}

// ---- quote / reaction / resend -------------------------------------------

/** The message the composer is answering, if any. */
export const quote = signal<{ id: string; text: string } | null>(null);

export function quoteMessage(message: Message): void {
  quote.set({ id: message.id, text: message.text });
}

export function clearQuote(): void {
  quote.set(null);
}

/** Sends (or clears, with "") our reaction on a message. */
export async function reactTo(messageId: string, emoji: string): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;

  const apply = (value: string): void =>
    patchChannel(channel.id, (c) => ({
      ...c,
      messages: c.messages.map((m) => (m.id === messageId ? { ...m, reaction: value || undefined } : m)),
    }));

  if (!liveMode()) {
    apply(emoji);
    return;
  }

  try {
    await withAuth(() =>
      api.sendReaction(
        {
          emoji,
          messageId,
          conversationId: channel.id,
          waId: channel.waid ?? null,
          from: null,
        },
        channel.channelId ?? null,
      ),
    );
    apply(emoji);
  } catch {
    throw new Error("回应失败");
  }
}

/** Asks the server to send a failed message again. */
export async function resendMessage(message: Message): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;

  patchChannel(channel.id, (c) => ({
    ...c,
    messages: c.messages.map((m) => (m.id === message.id ? { ...m, state: "pending" as const } : m)),
  }));

  try {
    if (liveMode()) await withAuth(() => api.resendMessage(message.id));
    settle(channel.id, message.id, { state: "sent" });
  } catch {
    markFailed(channel.id, message.id);
  }
}

// ---- saved replies -------------------------------------------------------

export interface SavedReply {
  id: string;
  name: string;
  text: string;
}

export const replies = signal([] as SavedReply[]);

const DEMO_REPLIES: SavedReply[] = [
  { id: "r1", name: "打招呼", text: "Hi! Thanks for reaching out — how can I help today?" },
  { id: "r2", name: "发货时间", text: "Your order ships within 2 business days, tracking lands in your inbox." },
  { id: "r3", name: "退款政策", text: "We refund within 30 days of delivery, as long as the tags are still on." },
];

function asReply(row: Record<string, unknown>): SavedReply | null {
  const text = String(row.text ?? row.message ?? row.body ?? row.content ?? "").trim();
  if (!text) return null;
  return {
    id: String(row.id ?? row.replyId ?? text.slice(0, 24)),
    name: String(row.name ?? row.title ?? row.shortcut ?? "回复"),
    text,
  };
}

export async function loadReplies(): Promise<void> {
  if (!liveMode()) {
    replies.set(DEMO_REPLIES);
    return;
  }
  try {
    const res = await withAuth(() => api.listReplies());
    const payload = res.result ?? res.replies ?? [];
    const rows = (Array.isArray(payload) ? payload : ((payload as { items?: unknown[] })?.items ?? [])) as Record<
      string,
      unknown
    >[];
    replies.set(rows.map(asReply).filter((r): r is SavedReply => r !== null));
  } catch {
    replies.set([]);
  }
}

// ---- tags ----------------------------------------------------------------

export interface Tag {
  id: string;
  name: string;
}

export const tags = signal([] as Tag[]);

function asTag(row: Record<string, unknown>): Tag | null {
  const name = String(row.name ?? row.tagName ?? "").trim();
  if (!name) return null;
  return { id: String(row.id ?? row.tagId ?? name), name };
}

export async function loadTags(): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel || !liveMode()) {
    tags.set([]);
    return;
  }
  try {
    const res = await withAuth(() => api.conversationTags(channel.id));
    const payload = (res.result ?? res.tags ?? []) as unknown;
    const rows = (Array.isArray(payload) ? payload : ((payload as { items?: unknown[] })?.items ?? [])) as Record<
      string,
      unknown
    >[];
    tags.set(rows.map(asTag).filter((t): t is Tag => t !== null));
  } catch {
    tags.set([]);
  }
}

export async function addTag(name: string): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  const clean = name.trim();
  if (!channel || !clean) return;
  if (liveMode()) await withAuth(() => api.createTag(clean, channel.id));
  if (!tags().some((t: Tag) => t.name.toLowerCase() === clean.toLowerCase())) {
    tags.set([...tags(), { id: clean, name: clean }]);
  }
  if (liveMode()) await loadTags();
}

export async function removeTag(tag: Tag): Promise<void> {
  const channel = channels().find((c) => c.id === selectedId());
  if (!channel) return;
  if (liveMode()) await withAuth(() => api.deleteTag(tag.id, channel.id));
  tags.set(tags().filter((t: Tag) => t.id !== tag.id));
}
