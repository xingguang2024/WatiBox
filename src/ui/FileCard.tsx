import { Text, View } from "nsh";
import { bytes, extension } from "../format";
import { palette } from "../theme";
import type { FileMeta } from "../types";

/** An attachment: the extension badge, the name, the size. */
export function FileCard(props: { file: FileMeta; mine: boolean }) {
  const p = palette();
  const fg = props.mine ? p.onBubbleOut : p.text;
  const sub = props.mine ? "rgba(255,255,255,0.66)" : p.sub;

  return (
    <View
      style={{
        maxWidth: 268,
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        paddingHorizontal: 11,
        paddingVertical: 9,
        borderRadius: 16,
        backgroundColor: props.mine ? p.bubbleOut : p.bubbleIn,
        borderWidth: props.mine ? 0 : 1,
        borderColor: p.hair,
      }}
    >
      <View
        style={{
          width: 30,
          height: 34,
          borderRadius: 6,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: props.mine ? "rgba(255,255,255,0.18)" : p.chip,
        }}
      >
        <Text style={{ fontSize: 8, fontWeight: "700", color: fg }}>{extension(props.file.name)}</Text>
      </View>

      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 12.5, fontWeight: "500", color: fg }}>{props.file.name}</Text>
        <Text style={{ marginTop: 2, fontSize: 10, color: sub }}>{bytes(props.file.size)}</Text>
      </View>
    </View>
  );
}
