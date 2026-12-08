import { Text, View } from "nsh";
import { t } from "../i18n";
import { duration } from "../format";
import { fileUri, ensure, uriOf } from "../media";
import { isPlaying, lengthOf, positionOf, toggle } from "../playback";
import { palette } from "../theme";

/** The bar heights; the playhead lights the ones it has passed. */
const BARS = [6, 12, 8, 16, 10, 5, 13, 9, 15, 7];

/**
 * A voice note: press to play, press again to stop. The length comes from the
 * server when it sent one, else from the player once it has loaded.
 */
export function VoiceCard(props: {
  id: string;
  seconds: number;
  mine: boolean;
  /** A bundled asset or a `file:` URL, when the bytes are already here. */
  uri?: string;
  /** The server's name for them, fetched (and cached) on first play. */
  fileName?: string;
  onError?: (message: string) => void;
}) {
  const p = palette();
  const fg = props.mine ? p.onBubbleOut : p.text;
  const accent = props.mine ? "#FFFFFF" : p.accent;

  function start(src: string): void {
    toggle(props.id, src);
  }

  function press(): void {
    const ready = props.uri ?? uriOf(props.fileName);
    if (ready) {
      start(ready);
      return;
    }
    if (!props.fileName) {
      props.onError?.(t("chat.mediaUnavailable"));
      return;
    }
    void ensure(props.fileName)
      .then((path) => {
        if (!path) {
          props.onError?.(t("chat.mediaUnavailable"));
          return;
        }
        start(fileUri(path));
      })
      .catch(() => props.onError?.(t("chat.mediaUnavailable")));
  }

  return (
    <View
      onPress={press}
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
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: props.mine ? p.bubbleOut : p.chip }}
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
        <Text style={{ fontSize: 9, color: fg, marginLeft: isPlaying(props.id) ? 0 : 1 }}>
          {isPlaying(props.id) ? "❚❚" : "▶"}
        </Text>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
        <Each of={BARS} key="index">
          {(height, index) => {
            const played = isPlaying(props.id) || positionOf(props.id) > 0;
            const length = lengthOf(props.id) || props.seconds || 1;
            const ratio = played ? Math.min(1, positionOf(props.id) / length) : 0;
            const lit = played && index() / BARS.length < ratio;
            return (
              <View
                style={{
                  width: 2,
                  height: height(),
                  borderRadius: 1,
                  backgroundColor: lit ? accent : props.mine ? "rgba(255,255,255,0.75)" : p.faint,
                }}
              />
            );
          }}
        </Each>
      </View>

      <Text style={{ fontSize: 10.5, color: props.mine ? "rgba(255,255,255,0.8)" : p.sub }}>
        {label(props.id, props.seconds)}
      </Text>
    </View>
  );
}

/** `0:09`, and while it plays `0:03 / 0:09`. */
function label(id: string, seconds: number): string {
  const known = lengthOf(id);
  const length = known > 0 ? known : seconds;
  const position = positionOf(id);

  if (position > 0.2 && length > 0) {
    return `${duration(position)} / ${duration(length)}`;
  }
  // A note the server sent without a length shows one once the player knows it.
  return length > 0 ? duration(Math.round(length)) : "";
}
