// The shapes the panel renders. A subset of Wati's ConversationViewModel and
// Message, named the way the client talks about them (a Wati conversation is a
// Hoy-style "channel" here).

export type ChannelType = "whatsapp" | "instagram" | "messenger" | "tiktok" | "webchat" | "rcs";
export type ChatStatus = "open" | "pending" | "solved";
export type MessageState = "pending" | "sent" | "delivered" | "read" | "failed";

export interface Message {
  id: string;
  text: string;
  at: number;
  /** Sent by us (an agent), so it renders on the right. */
  mine: boolean;
  state?: MessageState;
  kind?: "text" | "note" | "event";
  /** A WhatsApp template (Wati's flattened shape), rendered as a card. */
  template?: TemplateData;
  /** An attachment, rendered as a file card (images could show a thumbnail later). */
  file?: FileMeta;
  /** A voice note: seconds and size, rendered as a player bar. */
  voice?: { seconds: number; size: number };
  /** Our own reaction on this message (one emoji). */
  reaction?: string;
  /** What this message quotes, when it answers another one. */
  quoted?: { author: string; text: string };
}

export interface FileMeta {
  name: string;
  size: number;
  /** `image/png`, `application/pdf`, … */
  mime: string;
}

/** Where a template's header media lives. */
export interface TemplateHeader {
  type?: number | string;
  /** "image" | "video" | "document" | "text" */
  typeString?: string;
  text?: string;
  /** Resolved media URL, when the server sent one. */
  link?: string;
  fileName?: string;
}

export interface TemplateButton {
  type?: number | string;
  /** Wati's sub types: QUICK_REPLY, URL, CALL, COPY_CODE, FLOW, … */
  subType?: string;
  text: string;
  url?: string;
  phoneNumber?: string;
}

export interface TemplateCard {
  title?: string;
  subtitle?: string;
  imageUrl?: string;
  buttons?: TemplateButton[];
}

/** Wati flattens Meta's `components[]` into this (`packages/shared/types/template.ts`). */
export interface TemplateData {
  name?: string;
  header?: TemplateHeader;
  body?: string;
  footer?: string;
  buttons?: TemplateButton[];
  carouselCards?: TemplateCard[];
  limitedTimeOffer?: { text?: string; expiresAt?: number };
}

export interface Channel {
  id: string;
  name: string;
  /** The phone number or handle under the name. */
  handle: string;
  /** Hue (0-360) for the avatar and the face colour. */
  hue: number;
  type: ChannelType;
  status: ChatStatus;
  unread: number;
  /** When WhatsApp's 24h customer-service window closes. */
  windowClosesAt: number;
  /** What a template send needs (`createNewMessageByIdentifier`). */
  contactId?: string;
  waid?: string;
  channelId?: string;
  /** The ticket behind the conversation: assign / close / pending all take it. */
  ticketId?: string;
  assigneeName?: string;
  messages: Message[];
}

export const CHANNEL_LABEL: Record<ChannelType, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  messenger: "Messenger",
  tiktok: "TikTok",
  webchat: "Web chat",
  rcs: "RCS",
};
