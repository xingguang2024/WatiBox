import { Text, View } from "nsh";
import { avatarColors, palette } from "../theme";
import type { ChannelType } from "../types";
import { ChannelBadge } from "./ChannelBadge";

/** Initials on a near-neutral tint. Hoy uses real portraits; until the API's
 * `avatar` is wired in, a hint of the channel's hue keeps faces scannable
 * without turning the panel into a colour chart. */
export function Avatar(props: {
  name: string;
  hue: number;
  size?: number;
  /** A dot for unread messages. */
  dot?: boolean;
  /** A ring for the open channel. */
  selected?: boolean;
  /** Where the conversation comes from: a badge at the bottom right. */
  channel?: ChannelType;
}) {
  const size = props.size ?? 36;
  const ink = avatarColors(props.hue);
  const p = palette();
  const initials = props.name
    .split(/\s+/)
    .filter((w) => w.length > 0)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: ink.bg,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ fontSize: Math.round(size * 0.35), fontWeight: "500", color: ink.fg, letterSpacing: 0.2 }}>
          {initials}
        </Text>
      </View>

      {props.selected ? (
        <View
          style={{
            position: "absolute",
            left: -2.5,
            top: -2.5,
            width: size + 5,
            height: size + 5,
            borderRadius: (size + 5) / 2,
            borderWidth: 1.5,
            borderColor: p.accent,
          }}
        />
      ) : null}

      {props.channel ? (
        <View style={{ position: "absolute", right: -2, bottom: -2 }}>
          <ChannelBadge
            type={props.channel}
            size={Math.max(11, Math.round(size * 0.38))}
            ring={p.surface}
          />
        </View>
      ) : null}

      {props.dot ? (
        <View
          style={{
            position: "absolute",
            right: -1,
            top: -1,
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: p.accent,
            borderWidth: 2,
            borderColor: p.surface,
          }}
        />
      ) : null}
    </View>
  );
}
