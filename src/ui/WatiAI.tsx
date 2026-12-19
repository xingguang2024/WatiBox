import { List, Text, View } from "nsh";
import { Input } from "nsh/base";
import { isRtl, t } from "../i18n";
import { live } from "../state";
import { palette } from "../theme";
import {
  aiBrowsing, aiBusy, aiDraft, aiError, aiMessages, aiPending, aiProgress, aiRecent, aiSending,
  aiStopping, aiSuggestions, aiVerified, browseAI, closeHistory, newAI, retryAI, selectAI, sendAI, stopAI,
} from "../watiAI";
import { AIAnswer } from "./AIAnswer";

function Sparkle(props: { size: number }) {
  const p = palette();
  const s = props.size;
  return (
    <View style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: p.accentSoft, position: "relative" }}>
      <Text style={{ position: "absolute", left: s * 0.16, top: s * 0.2, fontSize: s * 0.58, color: p.onBubbleOut }}>✦</Text>
      <Text style={{ position: "absolute", right: s * 0.13, top: s * 0.08, fontSize: s * 0.32, color: p.accent }}>✦</Text>
    </View>
  );
}

export function WatiAIRow(props: { onOpen: () => void }) {
  const p = palette();
  return (
    <View
      testID="ai-row"
      onPress={() => props.onOpen()}
      style={{ flexDirection: "row", alignItems: "center", gap: 11, paddingHorizontal: 12, paddingVertical: 7,
        borderBottomWidth: 1, borderColor: p.hair, cursor: "pointer" }}
      hoverStyle={{ backgroundColor: p.chip }}
      activeStyle={{ backgroundColor: p.accentSoft }}
    >
      <Sparkle size={34} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ fontSize: 13, fontWeight: "600", color: p.text }}>Wati AI</Text>
        <Text style={{ fontSize: 12, color: p.sub }}>{aiBusy() ? t("ai.working") : t("ai.ask")}</Text>
      </View>
      <Text style={{ fontSize: 16, color: p.faint }}>{isRtl() ? "‹" : "›"}</Text>
    </View>
  );
}

export function WatiAIChat(props: { onBack: () => void; onSettings: () => void }) {
  const p = palette();
  const idle = () => !aiBusy() && !aiStopping();
  const ready = () => live() && idle() && !aiPending() && !aiBrowsing() && aiVerified();
  const canSend = () => ready() && aiDraft().trim().length > 0;
  const submit = () => {
    if (canSend()) void sendAI();
  };

  return (
    <View style={{ flex: 1, backgroundColor: p.surface }}>
      <View desktop={{ windowDrag: true }} style={{ flexDirection: "row", alignItems: "center", gap: 8,
        height: 50, paddingLeft: 6, paddingRight: 12, borderBottomWidth: 1, borderColor: p.hair }}>
        <View testID="ai-back" onPress={() => aiBrowsing() ? closeHistory() : props.onBack()} hoverStyle={{ backgroundColor: p.chip }}
          style={{ width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
          <Text style={{ fontSize: 15, color: p.sub, marginTop: -2 }}>{isRtl() ? "›" : "‹"}</Text>
        </View>
        <Sparkle size={26} />
        <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: p.text, minWidth: 0, numberOfLines: 1 }}>{aiBrowsing() ? t("ai.history") : "Wati AI"}</Text>
        {live() && !aiBrowsing() ? (
          <View testID="ai-history" onPress={() => { if (idle()) void browseAI(); }} hoverStyle={{ backgroundColor: p.accentSoft }}
            style={{ paddingHorizontal: 7, paddingVertical: 6, borderRadius: 12, opacity: idle() ? 1 : 0.5,
              cursor: idle() ? "pointer" : "default" }}>
            <Text style={{ fontSize: 11.5, fontWeight: "500", color: p.sub }}>{t("ai.history")}</Text>
          </View>
        ) : null}
        {live() ? (
          <View testID="ai-new" onPress={() => { if (idle()) void newAI(); }} hoverStyle={{ backgroundColor: p.accentSoft }}
            style={{ paddingHorizontal: 9, paddingVertical: 6, borderRadius: 12, backgroundColor: p.chip,
              opacity: idle() ? 1 : 0.5, cursor: idle() ? "pointer" : "default" }}>
            <Text style={{ fontSize: 11.5, fontWeight: "500", color: p.sub }}>＋ {t("ai.new")}</Text>
          </View>
        ) : null}
      </View>

      {live() && aiBrowsing() ? (
        aiRecent().length ? (
          <List each={aiRecent()} keyExtractor={(row) => row.id} estimatedItemSize={44} style={{ flex: 1 }}>
            {(row) => (
              <View testID={`ai-history-${row().id}`} onPress={() => { if (idle()) void selectAI(row().id); }}
                hoverStyle={{ backgroundColor: p.chip }} style={{ padding: 13, borderBottomWidth: 1, borderColor: p.hair,
                  cursor: idle() ? "pointer" : "default" }}>
                <Text style={{ fontSize: 13, numberOfLines: 2, color: p.text }}>{row().title || t("ai.new")}</Text>
              </View>
            )}
          </List>
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontSize: 13, color: p.sub }}>{aiBusy() ? t("ai.working") : aiError() ? "" : t("ai.noHistory")}</Text>
          </View>
        )
      ) : !live() || aiMessages().length === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, gap: 12 }}>
          <Sparkle size={46} />
          <Text style={{ fontSize: 14, fontWeight: "500", color: p.text, textAlign: "center" }}>
            {!live() ? t("ai.login") : aiBusy() ? t("ai.working") : t("ai.welcome")}
          </Text>
          {!live() ? (
            <View testID="ai-settings" onPress={() => props.onSettings()} hoverStyle={{ opacity: 0.8 }}
              style={{ paddingHorizontal: 16, paddingVertical: 8, backgroundColor: p.accentSoft, borderRadius: 16, cursor: "pointer" }}>
              <Text style={{ fontSize: 13, fontWeight: "600", color: p.onBubbleOut }}>{t("settings.title")}</Text>
            </View>
          ) : null}
        </View>
      ) : (
        <List each={aiMessages().slice().reverse()} keyExtractor={(message) => message.id} inverted
          estimatedItemSize={72} scrollbar={false} style={{ flex: 1 }} contentStyle={{ paddingVertical: 8 }}>
          {(message) => (
            <View style={{ paddingHorizontal: 12, paddingVertical: 4, alignItems: message().mine ? "flex-end" : "flex-start" }}>
              <View selectable style={{ maxWidth: "100%", minWidth: 0, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 15,
                backgroundColor: message().mine ? p.bubbleOut : p.bubbleIn }}>
                {!message().mine && message().text ? (
                  <AIAnswer text={message().text} />
                ) : (
                  <Text style={{ fontSize: 13, lineHeight: 19, color: message().mine ? p.onBubbleOut : p.text }}>
                    {message().text || (aiBusy() ? t("ai.working") : aiPending() ? t("ai.pending") : t("ai.stopped"))}
                  </Text>
                )}
              </View>
            </View>
          )}
        </List>
      )}

      {live() && !aiBrowsing() && aiProgress() ? (
        <Text style={{ paddingHorizontal: 14, paddingVertical: 4, fontSize: 12, color: p.sub, numberOfLines: 2 }}>{aiProgress()}</Text>
      ) : null}
      {ready() && aiSuggestions().length > 0 ? (
        <View style={{ paddingHorizontal: 10, gap: 4 }}>
          {aiSuggestions().map((suggestion) => (
            <View onPress={() => aiDraft.set(suggestion)} hoverStyle={{ backgroundColor: p.accentSoft }}
              style={{ alignSelf: "flex-start", maxWidth: "100%", backgroundColor: p.chip, borderRadius: 12,
                paddingHorizontal: 10, paddingVertical: 5, cursor: "pointer" }}>
              <Text style={{ fontSize: 12, color: p.text, numberOfLines: 2 }}>{suggestion}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {live() && (aiError() || (aiPending() && idle() && !aiBrowsing())) ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 6 }}>
          <Text style={{ flex: 1, fontSize: 12, color: p.danger }}>{aiError() || t("ai.pending")}</Text>
          {!aiSending() ? (
            <View testID="ai-retry" onPress={() => { void retryAI(); }} hoverStyle={{ backgroundColor: p.accentSoft }}
              style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: p.chip, cursor: "pointer" }}>
              <Text style={{ fontSize: 12, color: p.text }}>{t("list.retry")}</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {live() && !aiBrowsing() ? (
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, paddingHorizontal: 10, paddingVertical: 9 }}>
          <View style={{ flex: 1, minHeight: 34, maxHeight: 110, justifyContent: "center", backgroundColor: p.chip,
            borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 }}
            focusWithinStyle={{ backgroundColor: p.surface, borderColor: p.accent, borderWidth: 1 }}>
            <Input testID="ai-input" value={aiDraft()} onChange={(e) => aiDraft.set(e.value)} onSubmit={submit}
              placeholder={t("ai.ask")} multiline submitBehavior="submit"
              style={{ fontSize: 13, lineHeight: 18, maxHeight: 96, color: p.text }} />
          </View>
          {!aiSending() ? (
            <View testID="ai-send" onPress={submit} hoverStyle={{ opacity: 0.9 }}
              style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center",
                backgroundColor: canSend() ? p.accent : p.chip, cursor: canSend() ? "pointer" : "default" }}>
              <Text style={{ fontSize: 15, fontWeight: "700", color: canSend() ? "#FFFFFF" : p.faint }}>↑</Text>
            </View>
          ) : (
            <View testID="ai-stop" onPress={() => { if (!aiStopping()) void stopAI(); }} hoverStyle={{ opacity: 0.85 }}
              style={{ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center",
                backgroundColor: p.text, opacity: aiStopping() ? 0.5 : 1, cursor: aiStopping() ? "default" : "pointer" }}>
              <View style={{ width: 11, height: 11, borderRadius: 2, backgroundColor: p.surface }} />
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}
