import { Text, View } from "nsh";
import { duration } from "../format";
import { palette } from "../theme";

/** A voice note: a play glyph, a fixed bar row, the length. */
export function VoiceCard(props: { seconds: number; mine: boolean }) {
  const p = palette();
  const fg = props.mine ? p.onBubbleOut : p.text;
  const bars = [6, 12, 8, 16, 10, 5, 13, 9, 15, 7];

  return (
    <View
      style={{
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
          width: 24,
          height: 24,
          borderRadius: 12,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: props.mine ? "rgba(255,255,255,0.2)" : p.chip,
        }}
      >
        <Text style={{ fontSize: 10, color: fg, marginLeft: 1 }}>▶</Text>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
        {bars.map((height, index) => (
          <View
            style={{
              width: 2,
              height,
              borderRadius: 1,
              backgroundColor: props.mine ? "rgba(255,255,255,0.75)" : p.faint,
            }}
          />
        ))}
      </View>

      <Text style={{ fontSize: 10.5, color: props.mine ? "rgba(255,255,255,0.8)" : p.sub }}>
        {duration(props.seconds)}
      </Text>
    </View>
  );
}
