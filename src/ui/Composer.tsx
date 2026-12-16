import { t } from "../i18n";
import { Text, View } from "nsh";
import { Input } from "nsh/base";
import { draft } from "../state";
import { palette } from "../theme";
import { MOTION } from "../motion";

export function Composer(props: {
  onSend: () => void;
  onTemplate?: () => void;
  onReplies?: () => void;
  onAttach?: () => void;
  onVoice?: () => void;
  onCancelVoice?: () => void;
  recording?: boolean;
  elapsed?: number;
  error?: string;
}) {
  const p = palette();
  // A function, not a const: the body runs once, the JSX re-runs.
  const canSend = () => draft().trim().length > 0;

  return (
    <View style={{ paddingHorizontal: 10, paddingTop: 8, paddingBottom: 8, gap: 5 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
        <View
          style={{
            flex: 1,
            backgroundColor: p.chip,
            borderRadius: 16,
            paddingHorizontal: 12,
            paddingVertical: 7,
            minHeight: 34,
            justifyContent: "center",
            transitionProperty: "background-color",
            transitionDuration: 140,
            transitionTimingFunction: "ease-out",
          }}
          focusWithinStyle={{ backgroundColor: p.surface, borderColor: p.accent, borderWidth: 1 }}
        >
          <Input
            value={draft()}
            onChange={(e) => draft.set(e.value)}
            onSubmit={() => props.onSend()}
            placeholder={t("composer.placeholder")}
            multiline
            submitBehavior="submit"
            style={{ fontSize: 13, lineHeight: 18, letterSpacing: -0.1, color: p.text }}
          />
        </View>

        <View
          onPress={() => {
            if (canSend()) props.onSend();
          }}
          style={{
            width: 30,
            height: 30,
            borderRadius: 15,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: canSend() ? p.accent : p.chip,
            cursor: canSend() ? "pointer" : "default",
            transform: "scale(1)",
            transitionProperty: "transform, background-color",
            transitionDuration: MOTION.fast,
            transitionTimingFunction: MOTION.ease,
          }}
          hoverStyle={canSend() ? { transform: "scale(1.07)", opacity: 0.92 } : undefined}
          activeStyle={canSend() ? { transform: "scale(0.93)" } : undefined}
        >
          <Text style={{ fontSize: 13, fontWeight: "700", color: canSend() ? "#FFFFFF" : p.faint, marginTop: -1 }}>
            ↑
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {props.recording ? (
          <>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingRight: 8 }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: p.danger }} />
              <Text style={{ fontSize: 9.5, color: p.danger }}>{`${t("composer.recording")} ${Math.floor((props.elapsed ?? 0) / 60)}:${String((props.elapsed ?? 0) % 60).padStart(2, "0")}`}</Text>
            </View>
            <View onPress={props.onVoice} style={{ cursor: "pointer", paddingVertical: 1, paddingRight: 8 }}>
              <Text style={{ fontSize: 9.5, color: p.danger }}>{t("composer.stopSend")}</Text>
            </View>
            <View
              testID="voice-cancel"
              onPress={props.onCancelVoice}
              style={{ cursor: "pointer", paddingVertical: 1, paddingRight: 8 }}
            >
              <Text style={{ fontSize: 9.5, color: p.sub }}>{t("composer.cancel")}</Text>
            </View>
          </>
        ) : (
          <>
        <View
          onPress={props.onAttach}
          style={{ cursor: props.onAttach ? "pointer" : "default", paddingVertical: 1, paddingRight: 8 }}
        >
          <Text style={{ fontSize: 9.5, color: props.onAttach ? p.accent : p.faint }}>{t("composer.attach")}</Text>
        </View>
        <View
          onPress={props.onReplies}
          style={{ cursor: props.onReplies ? "pointer" : "default", paddingVertical: 1, paddingRight: 8 }}
        >
          <Text style={{ fontSize: 9.5, color: props.onReplies ? p.accent : p.faint }}>{t("composer.quick")}</Text>
        </View>
        <View
          onPress={props.onTemplate}
          style={{ cursor: props.onTemplate ? "pointer" : "default", paddingVertical: 1, paddingRight: 8 }}
        >
          <Text style={{ fontSize: 9.5, color: props.onTemplate ? p.accent : p.faint }}>{t("composer.template")}</Text>
        </View>
        <View
          onPress={props.onVoice}
          style={{ cursor: props.onVoice ? "pointer" : "default", paddingVertical: 1, paddingRight: 8 }}
        >
          <Text style={{ fontSize: 9.5, color: props.onVoice ? p.accent : p.faint }}>{t("composer.voice")}</Text>
        </View>
          </>
        )}
        <Text style={{ fontSize: 9, color: p.faint, paddingLeft: 1 }}>
          {props.error ? props.error : t("composer.hint")}
        </Text>
      </View>
    </View>
  );
}
