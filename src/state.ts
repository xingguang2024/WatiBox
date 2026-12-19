// The panel's state. Signals live at module scope so closing the popup window
// (which unmounts its content) keeps the selected channel and the draft.

import { signal } from "nsh";
import { seed } from "./demo";
import { t } from "./i18n";
import type { Channel, ChannelType, FileMeta, Message, MessageState } from "./types";
import type { TemplateSummary } from "./templates";

export const channels = signal<Channel[]>(seed());
export const selectedId = signal<string | null>(null);
export const view = signal<"list" | "chat" | "ai">("list");
export const draft = signal("");
/** False while the panel shows demo data instead of a Wati session. */
export const live = signal(false);
/** The active inbox filter (a `ConversationFilterType` value). */
export const filter = signal(0);

/** The first page is still on its way (the live list can take a minute). */
export const listLoading = signal(false);
/** Why the list is empty, when it is not "no conversations". */
export const listError = signal("");

/** Which platform the list shows; `null` is all of them. */
export const channelFilter = signal<ChannelType | null>(null);

/** Per-filter counts for the chips; filled by the live poll or computed here. */
export const filterCounts = signal<Record<number, number>>({});

/** What the list shows: in live mode the server already filtered; in demo the
 * filter runs here so the chips do something. */
export function visibleChannels(): Channel[] {
  const byChannel = channelFilter() ? channels().filter((c) => c.type === channelFilter()) : channels();
  const all = byChannel;
  switch (filter()) {
    case 1:
      return all.filter((c) => c.status === "pending");
    case 3:
      return all.filter((c) => c.status !== "solved");
    case 8:
      return all.filter((c) => c.status === "pending");
    case 9:
      return all.filter((c) => c.status === "solved");
    case 13:
      return all.filter((c) => c.unread > 0);
    default:
      return all;
  }
}

/** Demo counts: the same mapping the chips use, computed locally. */
export function demoCounts(): Record<number, number> {
  const all = channels();
  return {
    0: all.length,
    3: all.filter((c) => c.status !== "solved").length,
    1: all.filter((c) => c.status === "pending").length,
    8: all.filter((c) => c.status === "pending").length,
    9: all.filter((c) => c.status === "solved").length,
    13: all.filter((c) => c.unread > 0).length,
  };
}

export function totalUnread(): number {
  return channels().reduce((n, c) => n + c.unread, 0);
}

export function currentChannel(): Channel | null {
  const id = selectedId();
  return id ? (channels().find((c) => c.id === id) ?? null) : null;
}

/** The channel at `index` of the rail, or null. */
export function channelAt(index: number): Channel | null {
  return channels()[index] ?? null;
}

export function openChannel(id: string): void {
  selectedId.set(id);
  view.set("chat");
  draft.set("");
  patchChannel(id, (c) => ({ ...c, unread: 0 }));
}

export function backToList(): void {
  view.set("list");
}

export function replaceChannels(list: Channel[]): void {
  channels.set(list);
  const id = selectedId();
  if (id && !list.some((c) => c.id === id)) selectedId.set(null);
}

/** Keeps the row order from the server and the local thread of the open channel. */
export function mergeChannels(list: Channel[]): void {
  const byId = new Map(channels().map((c) => [c.id, c]));
  replaceChannels(
    list.map((row) => {
      const old = byId.get(row.id);
      return old && old.messages.length > 0 ? { ...row, messages: old.messages } : row;
    }),
  );
}

/** Adds a later page under the rows already shown, keeping their messages. */
export function appendChannels(list: Channel[]): void {
  const existing = channels();
  const known = new Set(existing.map((c) => c.id));
  const added = list.filter((row) => !known.has(row.id));
  if (added.length > 0) replaceChannels([...existing, ...added]);
}

export function patchChannel(id: string, fn: (c: Channel) => Channel): void {
  channels.update((list) => list.map((c) => (c.id === id ? fn(c) : c)));
}

/** Adds an optimistic message; returns its id. */
export function appendLocal(channelId: string, text: string): string {
  const id = `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const message: Message = { id, text, at: Date.now(), mine: true, state: "pending", kind: "text" };
  patchChannel(channelId, (c) => ({ ...c, messages: [...c.messages, message] }));
  return id;
}

/** Replaces the optimistic message (by local id) with what the server said. */
export function settle(
  channelId: string,
  localId: string,
  change: { id?: string; state?: MessageState },
): void {
  patchChannel(channelId, (c) => ({
    ...c,
    messages: c.messages.map((m) =>
      m.id === localId
        ? { ...m, id: change.id ?? m.id, state: change.state ?? m.state }
        : m,
    ),
  }));
}

export function setMessages(channelId: string, messages: Message[]): void {
  patchChannel(channelId, (c) => ({ ...c, messages }));
}

export function markFailed(channelId: string, localId: string): void {
  settle(channelId, localId, { state: "failed" });
}

/** Demo path: drop a voice note into the open channel. */
export function sendVoiceDemo(seconds: number, size: number): void {
  const channel = currentChannel();
  if (!channel) return;

  const id = `local_${Date.now().toString(36)}`;
  const message: Message = {
    id,
    text: t("msg.voiceShort"),
    at: Date.now(),
    mine: true,
    state: "pending",
    kind: "text",
    voice: { seconds, size },
  };

  patchChannel(channel.id, (c) => ({ ...c, messages: [...c.messages, message] }));
  setTimeout(() => setState(channel.id, id, "sent"), 600);
  setTimeout(() => setState(channel.id, id, "delivered"), 1500);
}

/** Demo path: drop a file card into the open channel. */
export function sendFileDemo(file: FileMeta): void {
  const channel = currentChannel();
  if (!channel) return;

  const id = `local_${Date.now().toString(36)}`;
  const message: Message = {
    id,
    text: file.name,
    at: Date.now(),
    mine: true,
    state: "pending",
    kind: "text",
    file,
  };

  patchChannel(channel.id, (c) => ({ ...c, messages: [...c.messages, message] }));
  setTimeout(() => setState(channel.id, id, "sent"), 600);
  setTimeout(() => setState(channel.id, id, "delivered"), 1500);
}

/** Demo path: drop a filled template into the open channel. */
export function sendTemplateDemo(template: TemplateSummary, values: Record<string, string>): void {
  const channel = currentChannel();
  if (!channel) return;

  const body = template.body.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (whole, name: string) => {
    const value = values[name];
    return value && value.trim() ? value : whole;
  });

  const id = `local_${Date.now().toString(36)}`;
  const message: Message = {
    id,
    text: body,
    at: Date.now(),
    mine: true,
    state: "pending",
    kind: "text",
    template: { ...template.template, body },
  };

  patchChannel(channel.id, (c) => ({ ...c, messages: [...c.messages, message] }));
  setTimeout(() => setState(channel.id, id, "sent"), 600);
  setTimeout(() => setState(channel.id, id, "delivered"), 1500);
}

// --- demo only: stands in for the server's echo and delivery receipts --------

export function sendDemo(text: string): void {
  const body = text.trim();
  const channel = currentChannel();
  if (!body || !channel) return;

  const id = appendLocal(channel.id, body);
  draft.set("");

  setTimeout(() => setState(channel.id, id, "sent"), 600);
  setTimeout(() => setState(channel.id, id, "delivered"), 1500);
}

export function retry(messageId: string): void {
  const channel = currentChannel();
  if (!channel) return;
  setState(channel.id, messageId, "pending");
  setTimeout(() => setState(channel.id, messageId, "sent"), 700);
}

function setState(channelId: string, messageId: string, state: MessageState): void {
  patchChannel(channelId, (c) => ({
    ...c,
    messages: c.messages.map((m) => (m.id === messageId && m.state !== "delivered" ? { ...m, state } : m)),
  }));
}
