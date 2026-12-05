import { t } from "../i18n";
import { Scroll, Text, View } from "nsh";
import { replies } from "../live";
import { palette } from "../theme";
import { appears, enter } from "../motion";

/** The saved replies, as a sheet over the chat. Loaded by whoever opens it. */
export function ReplyPicker(props: { onClose: () => void; onPick: (text: string) => void }) {
  const p = palette();
  const shown = appears();

  return (
    <View
      testID="reply-sheet"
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
        <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: p.text }}>{t("replies.title")}</Text>
        <View onPress={props.onClose} style={{ cursor: "pointer", padding: 4 }}>
          <Text style={{ fontSize: 12, color: p.faint }}>✕</Text>
        </View>
      </View>

      <Scroll style={{ flex: 1 }} scrollbar={false}>
        {replies().length === 0 ? (
          <Text style={{ fontSize: 11, color: p.faint, padding: 8 }}>{t("replies.empty")}</Text>
        ) : (
          replies().map((reply) => (
            <View
              onPress={() => {
                props.onPick(reply.text);
                props.onClose();
              }}
              style={{
                paddingVertical: 8,
                paddingHorizontal: 9,
                borderRadius: 10,
                cursor: "pointer",
                gap: 2,
              }}
              hoverStyle={{ backgroundColor: p.chip }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: p.sub }}>{reply.name}</Text>
              <Text style={{ fontSize: 12, lineHeight: 16.5, color: p.text }}>{reply.text}</Text>
            </View>
          ))
        )}
      </Scroll>
    </View>
  );
}
