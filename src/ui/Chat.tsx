import { t, tf } from "../i18n";
import { effect, Image, List, Picker, signal, Text, View } from "nsh";
import { clock, dayLabel, linkify, preview as shorten, trailingSpaces, windowLeft, type TextSegment } from "../format";
import { currentChannel, draft, live, retry, sendFileDemo, sendTemplateDemo, sendVoiceDemo } from "../state";
import { submit } from "../actions";
import {
  clearQuote,
  hasOlder,
  loadOlder,
  loadingOlder,
  loadReplies,
  quote,
  quoteMessage,
  reactTo,
  resendMessage,
  sendFileData,
  sendFileWith,
  sendTemplateWith,
  sendVoice,
} from "../live";
import { FileCard } from "./FileCard";
import { ImageBubble } from "./ImageBubble";
import { VoiceCard } from "./VoiceCard";
import { InboxActions } from "./InboxActions";
import { ContactSheet } from "./ContactSheet";
import { cancelRecording, micStatus, requestMic, startRecording, stopRecording } from "../voice";
import { openAttachment, openExternal, revealAttachment } from "../media";
import { playbackError } from "../playback";
import { readDropped } from "../files";
import { Menu } from "nsh/desktop";
import { Clipboard } from "nsh";
import { ReplyPicker } from "./ReplyPicker";
import { TemplatePicker } from "./TemplatePicker";
import type { TemplateSummary } from "../templates";
import { palette } from "../theme";
import { appears, enter, tint } from "../motion";
import { CHANNEL_LABEL, type ContactShare, type LocationShare, type Message, type Quoted, type Reaction } from "../types";
import { Avatar } from "./Avatar";
import { Composer } from "./Composer";
import { TemplateMessage } from "./Template";

/** Messages from one side within this window render as one run. */
const GROUP_MS = 5 * 60_000;

const picker = signal(false);
const actions = signal(false);
const contact = signal(false);
const dragging = signal(false);
const repliesOpen = signal(false);
const attachError = signal("");
const recording = signal(false);
const elapsed = signal(0);
/** The picture the lightbox shows. */
const preview = signal<string | null>(null);
let recordingTimer: number | undefined;
/** Watches the grant while the system prompt is up. */
let micTimer: number | undefined;

function stopMicWatch(): void {
  if (micTimer !== undefined) {
    clearInterval(micTimer);
    micTimer = undefined;
  }
}

interface Row {
  id: string;
  day?: string;
  message?: Message;
  first?: boolean;
  last?: boolean;
}

function dayKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/**
 * The rows the list draws, newest first.
 *
 * The list is inverted (item 0 at the bottom, chat style), so it is fed in
 * reverse: the newest message is index 0. Grouping is worked out in reading
 * order and the result is turned around; a day's separator, which reading
 * order puts before that day's first message, is moved to sit before that
 * day's messages once reversed too (otherwise it would read as the separator
 * of the day before).
 */
function buildRows(messages: Message[]): Row[] {
  const rows: Row[] = [];

  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    const prev = messages[i - 1];
    const next = messages[i + 1];

    const first = !prev || !sameRun(prev, m) || m.at - prev.at > GROUP_MS || dayKey(prev.at) !== dayKey(m.at);
    const last = !next || !sameRun(m, next) || next.at - m.at > GROUP_MS || dayKey(next.at) !== dayKey(m.at);

    if (!prev || dayKey(prev.at) !== dayKey(m.at)) {
      rows.push({ id: `day_${dayKey(m.at)}`, day: dayLabel(m.at) });
    }

    rows.push({ id: m.id, message: m, first, last });
  }

  // Newest first, and each day's separator in front of its own messages: in
  // reading order the separator precedes the day; reversed, it would trail it.
  const out: Row[] = [];
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (row.day) continue;
    out.push(row);
    const before = rows[i - 1];
    if (before?.day) out.push(before);
  }
  return out;
}

/** A system row (a ticket event, a private note) stands alone; bubbles group by side. */
function sameRun(a: Message, b: Message): boolean {
  const aside = (m: Message) => m.kind === "event" || m.kind === "note";
  return !aside(a) && !aside(b) && a.mine === b.mine;
}

function ticks(m: Message): string {
  switch (m.state) {
    case "pending":
      return "···";
    case "sent":
      return "✓";
    case "delivered":
    case "read":
      return "✓✓";
    case "failed":
      return t("chat.retry");
    default:
      return clock(m.at);
  }
}

export function Chat(props: { onBack: () => void }) {
  const p = palette();
  const channel = () => currentChannel();

  // Keep the newest message in view when the channel changes or one arrives.
  // (handled by the inverted List: it starts at the end and keeps its distance
  // from it as content grows)

  // A voice note that could not play says so in the composer's error line.
  effect(() => {
    if (playbackError()) attachError.set(t("chat.playFailed"));
  });

  if (!channel()) return null;

  function stopRecordingTimer(): void {
    if (recordingTimer !== undefined) {
      clearInterval(recordingTimer);
      recordingTimer = undefined;
    }
  }

  /** Drops the take in progress: nothing is sent. */
  function cancelVoice(): void {
    stopMicWatch();
    stopRecordingTimer();
    if (recording()) {
      recording.set(false);
      cancelRecording();
    }
    elapsed.set(0);
    attachError.set("");
  }

  function toggleVoice(): void {
    attachError.set("");

    if (recording()) {
      recording.set(false);
      stopRecordingTimer();
      const take = stopRecording();
      if (!take) {
        attachError.set(t("chat.recordFailed"));
        return;
      }
      if (live()) void sendVoice(take);
      else sendVoiceDemo(take.seconds, take.size);
      return;
    }

    // The grant decides what the mic button can do: only `authorized` records.
    switch (micStatus()) {
      case "authorized":
        beginRecording();
        return;
      case "undetermined":
        // First press: ask, then start by itself once the prompt is allowed.
        if (!requestMic()) {
          attachError.set(t("chat.micUnavailable"));
          return;
        }
        attachError.set(t("chat.micAsk"));
        watchMic();
        return;
      case "unsupported":
        attachError.set(t("chat.micUnavailable"));
        return;
      default:
        attachError.set(t("chat.micDenied"));
        return;
    }
  }

  function beginRecording(): void {
    if (!startRecording()) {
      attachError.set(t("chat.recordFailed"));
      return;
    }
    attachError.set("");
    elapsed.set(0);
    recording.set(true);
    recordingTimer = setInterval(() => elapsed.update((n) => n + 1), 1000);
  }

  /** Polls the grant after the prompt: recording starts as soon as it is allowed. */
  function watchMic(): void {
    stopMicWatch();
    let waited = 0;
    micTimer = setInterval(() => {
      waited += 400;
      const status = micStatus();
      if (status === "authorized") {
        stopMicWatch();
        beginRecording();
        return;
      }
      if (status !== "undetermined" || waited >= 30_000) {
        stopMicWatch();
        attachError.set(t("chat.micDenied"));
      }
    }, 400);
  }

  /** Right-click on a file card: open it, or show it in Finder. */
  function fileMenu(m: Message, at?: { x: number; y: number }): void {
    const name = m.file?.fileName;
    if (!name) {
      attachError.set(t("chat.mediaUnavailable"));
      return;
    }
    void Menu.popup(
      [
        {
          label: t("chat.openFile"),
          onSelect: () =>
            void openAttachment(name).catch(() => attachError.set(t("chat.mediaUnavailable"))),
        },
        {
          label: t("chat.revealFile"),
          onSelect: () =>
            void revealAttachment(name).catch(() => attachError.set(t("chat.mediaUnavailable"))),
        },
      ],
      at,
    );
  }

  /** Right-click on a bubble: quote it, react to it, resend it. */
  /** The message's words, with any address in them tappable. */
function MessageBody(props: { text: string; mine: boolean }) {
  const p = palette();
  const segments = linkify(props.text);
  const base = {
    fontSize: 13,
    lineHeight: 18.5,
    letterSpacing: -0.1,
    color: props.mine ? p.onBubbleOut : p.text,
  } as const;

  // Without a link there is nothing to press: one Text wraps the way the
  // platform wraps text. The row below only wraps between segments, so a long
  // paragraph would run past the bubble.
  if (segments.every((segment) => !segment.url)) {
    return <Text style={base}>{props.text}</Text>;
  }

  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start" }}>
      {segments.map((segment: TextSegment, index) => {
        const gap = index > 0 ? trailingSpaces(segments[index - 1].text) : 0;
        const gapStyle = gap > 0 ? { marginLeft: gap * 3.4 } : undefined;
        return segment.url ? (
          <Text
            onPress={() => {
              if (!openExternal(segment.url)) attachError.set(t("chat.linkFailed"));
            }}
            style={{ ...base, ...gapStyle, color: p.accent, textDecorationLine: "underline", flexShrink: 1, maxWidth: "100%" }}
          >
            {segment.text}
          </Text>
        ) : (
          <Text style={{ ...base, ...gapStyle, flexShrink: 1, maxWidth: "100%" }}>
            {segment.text}
          </Text>
        );
      })}
    </View>
  );
}

function openMenu(m: Message, at?: { x: number; y: number }): void {
    const items = [
      { label: t("chat.copy"), onSelect: () => void Clipboard.writeText(m.text) },
      { label: t("chat.quote"), onSelect: () => quoteMessage(m) },
      { label: "👍", onSelect: () => void reactTo(m.id, "👍").catch(() => attachError.set(t("chat.reactionFailed"))) },
      { label: "❤️", onSelect: () => void reactTo(m.id, "❤️").catch(() => attachError.set(t("chat.reactionFailed"))) },
      { label: "😄", onSelect: () => void reactTo(m.id, "😄").catch(() => attachError.set(t("chat.reactionFailed"))) },
      m.state === "failed"
        ? { label: t("chat.resend"), onSelect: () => void resendMessage(m) }
        : (null as never),
      m.reaction ? { label: t("chat.removeReaction"), onSelect: () => void reactTo(m.id, "").catch(() => attachError.set(t("chat.reactionFailed"))) } : (null as never),
    ].filter(Boolean);

    void Menu.popup(items, at);
  }

  function dropFiles(event: {
    files: { file: File | null; name: string; type: string; size: number; status: string }[];
    uris: string[];
  }): void {
    dragging.set(false);
    attachError.set("");

    void (async () => {
      // A drag from Finder carries `file:` URLs; a drop from inside the app
      // may carry File objects. Both end in the same place.
      if (event.files.length > 0) {
        for (const item of event.files) {
          if (!item.file) {
            attachError.set(`${item.name} ${t("chat.tooBig")}`);
            continue;
          }
          if (live()) await sendFileWith(item.file, item.name, item.type);
          else sendFileDemo({ name: item.name, size: item.size, mime: item.type });
        }
        return;
      }

      for (const uri of event.uris) {
        const dropped = readDropped(uri);
        if (!dropped) {
          attachError.set(t("chat.unreadable"));
          continue;
        }
        if ("tooBig" in dropped) {
          attachError.set(tf("chat.dropTooBig", { n: Math.round(dropped.size / 1024 / 1024) }));
          continue;
        }
        if (live()) await sendFileData(dropped.name, dropped.mime, dropped.data, dropped.size);
        else sendFileDemo({ name: dropped.name, size: dropped.size, mime: dropped.mime });
      }
    })();
  }

  async function attach(): Promise<void> {
    attachError.set("");
    try {
      const picked = await Picker.pickFiles({ maxSize: 8 * 1024 * 1024 });
      for (const item of picked) {
        if (!item.file) {
          attachError.set(`${item.name} ${t("chat.tooBig")}`);
          continue;
        }
        if (live()) await sendFileWith(item.file, item.name, item.type);
        else sendFileDemo({ name: item.name, size: item.size, mime: item.type });
      }
    } catch (e) {
      attachError.set(e instanceof Error ? e.message : t("chat.pickFailed"));
    }
  }

  const rows = () => buildRows(channel()?.messages ?? []);
  const left = () => windowLeft(channel()?.windowClosesAt ?? 0);
  const closed = () => left() === t("time.windowClosed");

  const shown = appears();

  return (
    <View
      testID="chat-drop"
      style={{ flex: 1, position: "relative", ...enter(shown(), 10) }}
      onFileDragEnter={() => dragging.set(true)}
      onFileDragLeave={() => dragging.set(false)}
      onFileDrop={dropFiles}
    >
      <View
        desktop={{ windowDrag: true }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingLeft: 6,
          paddingRight: 12,
          height: 50,
          borderBottomWidth: 1,
          borderColor: p.hair,
        }}
      >
        <View
          onPress={() => {
            cancelVoice();
            props.onBack();
          }}
          style={{
            width: 26,
            height: 26,
            borderRadius: 13,
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            ...tint,
          }}
          hoverStyle={{ backgroundColor: p.chip }}
        >
          <Text style={{ fontSize: 15, color: p.sub, marginTop: -2 }}>‹</Text>
        </View>

        <View
          onPress={() => contact.set(true)}
          style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, cursor: "pointer" }}
        >
          <Avatar name={channel()!.name} hue={channel()!.hue} size={24} channel={channel()!.type} uri={channel()!.avatarUrl} file={channel()!.avatarFile} />

          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 12.5, fontWeight: "600", letterSpacing: -0.1, color: p.text }}>
              {channel()!.name}
            </Text>
            <Text style={{ marginTop: 0.5, fontSize: 10.5, color: p.sub }}>
              {CHANNEL_LABEL[channel()!.type]} · {channel()!.handle}
            </Text>
          </View>
        </View>

        <View
          onPress={() => {
            actions.set(true);
          }}
          style={{
            width: 24,
            height: 24,
            borderRadius: 12,
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            ...tint,
          }}
          hoverStyle={{ backgroundColor: p.chip }}
        >
          <Text style={{ fontSize: 13, color: p.sub, marginTop: -3 }}>···</Text>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <View
            style={{
              width: 5,
              height: 5,
              borderRadius: 3,
              backgroundColor: closed() ? p.danger : p.faint,
            }}
          />
          <Text style={{ fontSize: 10, color: closed() ? p.danger : p.faint }}>{left()}</Text>
        </View>
      </View>

      {/* The thread is a recycling list, newest at the bottom: only the rows
          near the viewport exist, so a long history costs what is on screen.
          Inverted, it opens at the newest and keeps its distance from the end
          as messages arrive — the reader is not pulled down while reading. */}
      <List
        testID="chat-body"
        each={rows()}
        keyExtractor={(row) => row.id}
        inverted
        estimatedItemSize={56}
        scrollbar={false}
        style={{ flex: 1 }}
        contentStyle={{ paddingTop: 6, paddingBottom: 10 }}
        // In an inverted list the "end" is the top, where the older messages
        // are: one page is asked for as it comes near, once per approach.
        onLoadMore={() => {
          if (!hasOlder() || loadingOlder()) return;
          loadOlder().catch(() => attachError.set(t("chat.olderFailed")));
        }}
        footer={
          loadingOlder() ? (
            <View style={{ alignItems: "center", paddingTop: 8, paddingBottom: 2 }}>
              <Text style={{ fontSize: 9.5, color: p.faint }}>{t("chat.loadingOlder")}</Text>
            </View>
          ) : hasOlder() ? (
            // Short threads cannot be scrolled, so the page stays one press away.
            <View
              onPress={() => {
                if (loadingOlder()) return;
                loadOlder().catch(() => attachError.set(t("chat.olderFailed")));
              }}
              style={{ alignItems: "center", paddingTop: 8, paddingBottom: 2, cursor: "pointer" }}
            >
              <View
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                  borderRadius: 9,
                  backgroundColor: p.chip,
                }}
                hoverStyle={{ backgroundColor: p.hair }}
              >
                <Text style={{ fontSize: 9.5, color: p.sub }}>{t("chat.older")}</Text>
              </View>
            </View>
          ) : null
        }
      >
        {(row) => {
          const r = row();

            if (r.day) {
              return (
                <View style={{ alignItems: "center", paddingTop: 12, paddingBottom: 7 }}>
                  <View style={{ paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 8, backgroundColor: p.chip }}>
                    <Text style={{ fontSize: 10, letterSpacing: 0.1, color: p.sub }}>{r.day}</Text>
                  </View>
                </View>
              );
            }

            const m = r.message;
            if (!m) return <View />;
            if (m.kind === "event") return <EventLine text={m.text} />;
            if (m.kind === "note") return <NoteCard text={m.text} author={m.author} />;

            const first = r.first === true;
            const last = r.last === true;
            // A run hugs its side: only the run's first bubble keeps its far
            // top corner round, the rest tuck in.
            const radius = {
              borderTopLeftRadius: m.mine ? 16 : first ? 16 : 6,
              borderTopRightRadius: m.mine ? (first ? 16 : 6) : 16,
              borderBottomLeftRadius: m.mine ? 16 : last ? 6 : 6,
              borderBottomRightRadius: m.mine ? 6 : 16,
            };

            const author = m.quoted ? (m.quoted.author ?? (m.quoted.mine ? t("msg.agent") : channel()!.name)) : "";
            const reactions = reactionsOf(m);

            return (
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: m.mine ? "flex-end" : "flex-start",
                  paddingHorizontal: 12,
                  paddingTop: first ? 5 : 1.5,
                }}
              >
                <View style={{ maxWidth: 300, alignItems: m.mine ? "flex-end" : "flex-start" }}>
                  {m.quoted ? <QuotedBlock quoted={m.quoted} author={author} /> : null}

                  {m.voice ? (
                    <VoiceCard
                      id={m.id}
                      seconds={m.voice.seconds}
                      mine={m.mine}
                      uri={m.voice.uri}
                      fileName={m.voice.fileName}
                      onError={(message) => attachError.set(message)}
                    />
                  ) : m.image ? (
                    <ImageBubble
                      mine={m.mine}
                      uri={m.image.uri}
                      fileName={m.image.fileName}
                      onOpen={(uri) => preview.set(uri)}
                      onError={(message) => attachError.set(message)}
                    />
                  ) : m.file ? (
                    <FileCard
                      file={m.file}
                      mine={m.mine}
                      onPress={() => void openAttachment(m.file?.fileName).catch(() => attachError.set(t("chat.mediaUnavailable")))}
                      onContextMenu={(at) => fileMenu(m, at)}
                    />
                  ) : m.template ? (
                    <TemplateMessage
                      template={m.template}
                      mine={m.mine}
                      onReply={(text) => submit(text)}
                      onOpenLink={(url) => {
                        if (!openExternal(url)) attachError.set(t("chat.linkFailed"));
                      }}
                      onOpenImage={(uri) => preview.set(uri)}
                      onFlow={() => attachError.set(t("chat.flowHint"))}
                    />
                  ) : m.contacts ? (
                    <ContactsCard contacts={m.contacts} mine={m.mine} />
                  ) : m.location ? (
                    <LocationCard location={m.location} mine={m.mine} onOpen={openMap} />
                  ) : m.notice ? (
                    <View
                      testID="notice-bubble"
                      style={{
                        maxWidth: 268,
                        backgroundColor: m.mine ? p.bubbleOut : p.bubbleIn,
                        borderRadius: 16,
                        borderWidth: m.mine ? 0 : 1,
                        borderColor: p.hair,
                        paddingHorizontal: 11,
                        paddingTop: 7,
                        paddingBottom: last ? 5 : 7,
                        ...radius,
                      }}
                    >
                      <Text style={{ fontSize: 12.5, fontStyle: "italic", color: m.mine ? p.onBubbleOut : p.faint }}>
                        {t(m.notice === "deleted" ? "msg.deleted" : "msg.unsupported")}
                      </Text>
                    </View>
                  ) : (
                    <View
                      onPress={m.state === "failed" ? () => retry(m.id) : undefined}
                      // Selectable: drag a range over the text and copy it, as in
                      // any other chat. The platform then owns right-click on the
                      // glyphs; the menu is still one press away on the bubble's edge.
                      selectable
                      onContextMenu={(e) => openMenu(m, e.pagePosition)}
                      style={{
                        maxWidth: 268,
                        backgroundColor: m.mine ? p.bubbleOut : p.bubbleIn,
                        borderRadius: 16,
                        borderWidth: m.mine ? 0 : 1,
                        borderColor: p.hair,
                        paddingHorizontal: 11,
                        paddingTop: 7,
                        paddingBottom: last ? 5 : 7,
                        cursor: m.state === "failed" ? "pointer" : "default",
                        ...radius,
                      }}
                    >
                      <MessageBody text={m.text} mine={m.mine} />

                      {last || m.state === "failed" ? (
                        <Text
                          style={{
                            marginTop: 1.5,
                            fontSize: 9.5,
                            textAlign: "right",
                            color: m.state === "failed" ? p.danger : m.mine ? "rgba(255,255,255,0.5)" : p.faint,
                          }}
                        >
                          {ticks(m)}
                        </Text>
                      ) : null}
                    </View>
                  )}

                  {reactions.length > 0 ? <Reactions list={reactions} /> : null}
                </View>
              </View>
            );

          }}
      </List>

      {closed() ? (
        <View
          style={{
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderTopWidth: 1,
            borderColor: p.hair,
            backgroundColor: p.chip,
          }}
        >
          <Text style={{ fontSize: 10, color: p.danger }}>{t("chat.windowClosed")}</Text>
        </View>
      ) : null}

      {quote() ? <QuoteBanner text={quote()?.text ?? ""} onClear={() => clearQuote()} /> : null}

      <Composer
        onReplies={() => {
          void loadReplies();
          repliesOpen.set(true);
        }}
        onSend={() => submit(draft())}
        onTemplate={() => picker.set(true)}
        onAttach={() => attach()}
        onVoice={() => toggleVoice()}
        onCancelVoice={() => cancelVoice()}
        recording={recording()}
        elapsed={elapsed()}
        error={attachError()}
      />

      {dragging() ? (
        <View
          style={{
            position: "absolute",
            left: 8,
            top: 8,
            right: 8,
            bottom: 8,
            borderRadius: 14,
            borderWidth: 2,
            borderStyle: "dashed",
            borderColor: p.accent,
            backgroundColor: p.accentSoft,
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
          }}
        >
          <Text style={{ fontSize: 13, fontWeight: "600", color: p.accent }}>{t("chat.drop")}</Text>
          <Text style={{ fontSize: 10.5, color: p.sub }}>{channel()?.name ?? ""}</Text>
        </View>
      ) : null}

      {actions() ? <InboxActions onClose={() => actions.set(false)} /> : null}

      {contact() ? <ContactSheet onClose={() => contact.set(false)} /> : null}

      {repliesOpen() ? (
        <ReplyPicker
          onClose={() => repliesOpen.set(false)}
          onPick={(text) => draft.set(text)}
        />
      ) : null}

      {picker() ? (
        <TemplatePicker
          onClose={() => picker.set(false)}
          onSend={async (template: TemplateSummary, values: Record<string, string>) => {
            if (live()) await sendTemplateWith(template, values);
            else sendTemplateDemo(template, values);
          }}
        />
      ) : null}

      {preview() ? <Lightbox uri={preview() ?? ""} onClose={() => preview.set(null)} /> : null}
    </View>
  );
}

/** A picture over the whole panel: the scrim, the image, a click to close. */
function Lightbox(props: { uri: string; onClose: () => void }) {
  const shown = appears();

  return (
    <View
      testID="lightbox"
      onPress={props.onClose}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(0,0,0,0.82)",
        cursor: "pointer",
        ...enter(shown(), 8),
      }}
    >
      <Image
        src={props.uri}
        style={{ width: 368, height: 500, objectFit: "contain" }}
      />
      <Text style={{ position: "absolute", top: 10, right: 12, fontSize: 12, color: "rgba(255,255,255,0.72)" }}>
        {t("chat.closePreview")}
      </Text>
    </View>
  );
}

/** What the composer is answering, sliding in when a message is quoted. */
function QuoteBanner(props: { text: string; onClear: () => void }) {
  const p = palette();
  const shown = appears();

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginHorizontal: 10,
        paddingHorizontal: 9,
        paddingVertical: 5,
        borderLeftWidth: 2,
        borderColor: p.accent,
        backgroundColor: p.chip,
        borderRadius: 6,
        ...enter(shown(), 6),
      }}
    >
      <Text style={{ flex: 1, fontSize: 10.5, color: p.sub }}>
        {`${t("chat.quoted")}${props.text.slice(0, 42)}`}
      </Text>
      <View
        onPress={props.onClear}
        style={{ cursor: "pointer", paddingHorizontal: 2 }}
        hoverStyle={{ opacity: 0.6 }}
      >
        <Text style={{ fontSize: 10.5, color: p.faint }}>✕</Text>
      </View>
    </View>
  );
}

/** Everyone's reactions on a message; our own optimistic one stands in for the list. */
function reactionsOf(m: Message): Reaction[] {
  if (m.reactions && m.reactions.length > 0) return m.reactions;
  return m.reaction ? [{ emoji: m.reaction, operator: true, mine: true }] : [];
}

/** One chip per emoji with how many, edged in the accent when ours is among them. */
function Reactions(props: { list: Reaction[] }) {
  const p = palette();
  const groups: { emoji: string; count: number; mine: boolean }[] = [];
  for (const reaction of props.list) {
    const hit = groups.find((group) => group.emoji === reaction.emoji);
    if (hit) {
      hit.count += 1;
      hit.mine = hit.mine || reaction.mine;
    } else {
      groups.push({ emoji: reaction.emoji, count: 1, mine: reaction.mine });
    }
  }

  return (
    <View testID="reactions" style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 3, marginBottom: 2 }}>
      <Each of={groups} key={(group) => group.emoji}>
        {(group) => (
          <View
            style={{
              paddingHorizontal: 6,
              paddingVertical: 1.5,
              borderRadius: 10,
              backgroundColor: p.surface,
              borderWidth: 1,
              borderColor: group().mine ? p.accent : p.hair,
            }}
          >
            <Text style={{ fontSize: 11 }}>{group().count > 1 ? `${group().emoji} ${group().count}` : group().emoji}</Text>
          </View>
        )}
      </Each>
    </View>
  );
}

/** What a reply answers, above the reply (the web's `renderContext`). */
function QuotedBlock(props: { quoted: Quoted; author: string }) {
  const p = palette();
  return (
    <View
      testID="quoted-block"
      style={{
        maxWidth: 268,
        marginBottom: 3,
        paddingLeft: 8,
        paddingRight: 9,
        paddingVertical: 5,
        borderRadius: 10,
        borderLeftWidth: 2.5,
        borderColor: p.accent,
        backgroundColor: p.chip,
      }}
    >
      <Text style={{ fontSize: 10.5, fontWeight: "600", color: p.accent }}>{props.author}</Text>
      <Text style={{ marginTop: 0.5, fontSize: 11.5, lineHeight: 15, color: p.sub }}>{shorten(props.quoted.text, 90)}</Text>
    </View>
  );
}

/** Shared contacts: a name and its numbers, one block each. */
function ContactsCard(props: { contacts: ContactShare[]; mine: boolean }) {
  const p = palette();
  const fg = props.mine ? p.onBubbleOut : p.text;
  const sub = props.mine ? "rgba(255,255,255,0.66)" : p.sub;

  return (
    <View
      testID="contacts-card"
      style={{
        maxWidth: 268,
        paddingBottom: 7,
        borderRadius: 16,
        borderWidth: props.mine ? 0 : 1,
        borderColor: p.hair,
        backgroundColor: props.mine ? p.bubbleOut : p.bubbleIn,
      }}
    >
      <Text style={{ fontSize: 9.5, color: sub, paddingHorizontal: 11, paddingTop: 7 }}>{t("msg.contacts")}</Text>
      <Each of={props.contacts} key={(contact, index) => `${index}`}>
        {(contact, index) => (
          <View
            style={{
              marginTop: 6,
              paddingHorizontal: 11,
              paddingTop: index() === 0 ? 0 : 6,
              borderTopWidth: index() === 0 ? 0 : 1,
              borderColor: p.hair,
              gap: 2,
            }}
          >
            {contact().name ? <Text style={{ fontSize: 13, fontWeight: "600", color: fg }}>{contact().name}</Text> : null}
            <Each of={contact().phones} key="index">
              {(phone) => <Text style={{ fontSize: 12, color: fg }}>{phone()}</Text>}
            </Each>
          </View>
        )}
      </Each>
    </View>
  );
}

/** A shared location, in the system's map app. */
function openMap(location: LocationShare): void {
  const url = `https://www.google.com/maps/search/?api=1&query=${location.latitude},${location.longitude}`;
  if (!openExternal(url)) attachError.set(t("chat.locationFailed"));
}

/** A shared location: the place or the coordinates, and a way into a map. */
function LocationCard(props: { location: LocationShare; mine: boolean; onOpen: (location: LocationShare) => void }) {
  const p = palette();
  const fg = props.mine ? p.onBubbleOut : p.text;
  const sub = props.mine ? "rgba(255,255,255,0.66)" : p.sub;
  const { location } = props;

  return (
    <View
      testID="location-card"
      style={{
        maxWidth: 268,
        borderRadius: 16,
        overflow: "hidden",
        borderWidth: props.mine ? 0 : 1,
        borderColor: p.hair,
        backgroundColor: props.mine ? p.bubbleOut : p.bubbleIn,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
          paddingHorizontal: 11,
          paddingTop: 9,
          paddingBottom: 8,
          backgroundColor: props.mine ? "rgba(255,255,255,0.12)" : p.chip,
        }}
      >
        <Text style={{ fontSize: 16 }}>📍</Text>
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text style={{ fontSize: 9.5, color: sub }}>{t("msg.location")}</Text>
          {location.address ? (
            <Text style={{ fontSize: 12.5, fontWeight: "500", lineHeight: 16, color: fg }}>{location.address}</Text>
          ) : null}
          <Text style={{ fontSize: 11, color: sub }}>{`${location.latitude}, ${location.longitude}`}</Text>
        </View>
      </View>
      <View
        testID="location-open"
        onPress={() => props.onOpen(location)}
        style={{ height: 32, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
        hoverStyle={{ opacity: 0.7 }}
      >
        <Text style={{ fontSize: 12.5, fontWeight: "500", color: props.mine ? fg : p.accent }}>{`${t("msg.openMap")} ↗`}</Text>
      </View>
    </View>
  );
}

/** A ticket event (assigned, status changed): a centred system line, as the web draws it. */
function EventLine(props: { text: string }) {
  const p = palette();
  return (
    <View testID="event-line" style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 5 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: p.hair }} />
      <Text style={{ flexShrink: 1, fontSize: 10, lineHeight: 14, textAlign: "center", color: p.sub }}>{props.text}</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: p.hair }} />
    </View>
  );
}

/** A private note: team-only, so it sits apart from the chat with its author named. */
function NoteCard(props: { text: string; author?: string }) {
  const p = palette();
  return (
    <View testID="note-card" style={{ flexDirection: "row", paddingHorizontal: 12, paddingVertical: 2 }}>
      <View
        style={{
          maxWidth: 300,
          borderRadius: 12,
          borderLeftWidth: 2.5,
          borderLeftColor: p.warn,
          borderWidth: 1,
          borderColor: p.hair,
          backgroundColor: p.chip,
          paddingLeft: 9,
          paddingRight: 10,
          paddingVertical: 6,
        }}
      >
        <Text style={{ fontSize: 9.5, fontWeight: "600", color: p.warn }}>
          {props.author ? `${t("msg.note")} · ${props.author}` : t("msg.note")}
        </Text>
        <Text style={{ marginTop: 1, fontSize: 12.5, lineHeight: 17, color: p.text }}>{props.text}</Text>
      </View>
    </View>
  );
}
