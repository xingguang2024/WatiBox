import { t } from "../i18n";
import { effect, Scroll, signal, Text, View } from "nsh";
import {
  addTag,
  assignCurrent,
  closeCurrent,
  loadOperators,
  loadTags,
  pendCurrent,
  removeTag,
  tags,
  type Operator,
} from "../live";
import { currentChannel } from "../state";
import { Input } from "nsh/base";
import { palette } from "../theme";
import { MOTION } from "../motion";
import { appears, enter } from "../motion";

const step = signal<"menu" | "assign">("menu");
const operators = signal<Operator[]>([]);
const loading = signal(false);
const busy = signal(false);
const error = signal("");
const tagDraft = signal("");

/** Close / pend / assign the open conversation. */
export function InboxActions(props: { onClose: () => void }) {
  const p = palette();
  const shown = appears();
  const channel = currentChannel();

  // Each opening starts at the menu.
  effect(() => {
    step.set("menu");
    error.set("");
    tagDraft.set("");
    void loadTags();
  });

  async function run(action: () => Promise<void>): Promise<void> {
    if (busy()) return;
    busy.set(true);
    error.set("");
    try {
      await action();
      props.onClose();
    } catch (e) {
      error.set(e instanceof Error ? e.message : t("actions.failed"));
    } finally {
      busy.set(false);
    }
  }

  async function openAssign(): Promise<void> {
    step.set("assign");
    if (operators().length > 0) return;
    loading.set(true);
    try {
      operators.set(await loadOperators());
    } catch (e) {
      error.set(e instanceof Error ? e.message : t("actions.membersFailed"));
    } finally {
      loading.set(false);
    }
  }

  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        ...enter(shown(), 14),
        backgroundColor: p.surface,
        padding: 12,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {step() === "assign" ? (
          <View onPress={() => step.set("menu")} style={{ cursor: "pointer", paddingRight: 8 }}>
            <Text style={{ fontSize: 12, color: p.sub }}>‹</Text>
          </View>
        ) : null}
        <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: p.text }}>
          {step() === "assign" ? t("actions.assignTitle") : t("actions.title")}
        </Text>
        <View onPress={props.onClose} style={{ cursor: "pointer", padding: 4 }}>
          <Text style={{ fontSize: 12, color: p.faint }}>✕</Text>
        </View>
      </View>

      {step() === "menu" ? (
        <View style={{ gap: 6 }}>
          <Row label={t("actions.close")} onPress={() => run(closeCurrent)} />
          <Row label={t("actions.pending")} onPress={() => run(pendCurrent)} />
          <Row label={t("actions.assign")} onPress={() => openAssign()} />
          <Text style={{ fontSize: 10, color: p.faint, marginTop: 4 }}>
            {channel?.assigneeName ? `${t("actions.assignee")}${channel.assigneeName}` : t("actions.unassigned")}
          </Text>

          <Text style={{ fontSize: 10, color: p.faint, marginTop: 8 }}>{t("actions.tags")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
            {tags().length === 0 ? (
              <Text style={{ fontSize: 10.5, color: p.faint }}>{t("actions.noTags")}</Text>
            ) : (
              tags().map((tag) => (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    paddingHorizontal: 7,
                    paddingVertical: 2.5,
                    borderRadius: 8,
                    backgroundColor: p.accentSoft,
                  }}
                >
                  <Text style={{ fontSize: 10, color: p.accent }}>{tag.name}</Text>
                  <View onPress={() => void removeTag(tag).catch(() => error.set(t("actions.tagDeleteFailed")))} style={{ cursor: "pointer" }}>
                    <Text style={{ fontSize: 9, color: p.accent }}>✕</Text>
                  </View>
                </View>
              ))
            )}
          </View>
          <View
            style={{
              marginTop: 2,
              paddingHorizontal: 8,
              paddingVertical: 5,
              borderRadius: 8,
              backgroundColor: p.chip,
            }}
          >
            <Input
              value={tagDraft()}
              onChange={(e) => tagDraft.set(e.value)}
              onSubmit={() => {
                const name = tagDraft();
                tagDraft.set("");
                void addTag(name).catch(() => error.set(t("actions.tagFailed")));
              }}
              placeholder={t("actions.addTag")}
              style={{ fontSize: 11, color: p.text }}
            />
          </View>
        </View>
      ) : (
        <Scroll style={{ flex: 1 }} scrollbar={false}>
          {loading() ? (
            <Text style={{ fontSize: 11, color: p.faint, padding: 8 }}>{t("common.loading")}</Text>
          ) : operators().length === 0 ? (
            <Text style={{ fontSize: 11, color: p.faint, padding: 8 }}>{t("actions.noMembers")}</Text>
          ) : (
            operators().map((operator) => (
              <View
                onPress={() => run(() => assignCurrent(operator.id, operator.name))}
                style={{ paddingHorizontal: 10, paddingVertical: 9, cursor: "pointer" }}
                hoverStyle={{ backgroundColor: p.chip }}
              >
                <Text style={{ fontSize: 12.5, color: p.text }}>{operator.name}</Text>
              </View>
            ))
          )}
        </Scroll>
      )}

      {error() ? <Text style={{ fontSize: 10.5, color: p.danger }}>{error()}</Text> : null}
    </View>
  );
}

function Row(props: { label: string; onPress: () => void }) {
  const p = palette();
  return (
    <View
      onPress={props.onPress}
      style={{
        paddingHorizontal: 10,
        paddingVertical: 10,
        borderRadius: 9,
        cursor: "pointer",
        transform: "scale(1)",
        transitionProperty: "background-color, transform",
        transitionDuration: MOTION.fast,
        transitionTimingFunction: MOTION.ease,
      }}
      hoverStyle={{ backgroundColor: p.chip }}
      activeStyle={{ transform: "scale(0.985)", backgroundColor: p.accentSoft }}
    >
      <Text style={{ fontSize: 12.5, color: p.text }}>{props.label}</Text>
    </View>
  );
}
