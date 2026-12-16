import { effect, Image, Text, View } from "nsh";
import { avatarState, whenAvatar } from "../avatar";
import { ensure, uriOf } from "../media";
import { avatarColors, palette } from "../theme";
import type { ChannelType } from "../types";
import { ChannelBadge } from "./ChannelBadge";

/**
 * The contact's picture when the server sends one, over the initialled tint
 * that stands in until it loads (and stays when it cannot). The tint is what
 * makes a face scannable when there is no picture at all.
 */
export function Avatar(props: {
  name: string;
  hue: number;
  /** The contact's picture URL. */
  uri?: string;
  /** The picture as a server file name, downloaded through the media cache. */
  file?: string;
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

  // A file name becomes a `file:` URI once its bytes are cached; asking for
  // them here (once, gated by the media cache) is what puts the picture up.
  // `uriOf` reads a signal, so the row re-renders when the bytes land.
  const src = props.uri ?? uriOf(props.file);
  effect(() => {
    const file = props.file;
    if (!file || props.uri) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void ensure(file, undefined, { signal: controller.signal }).catch(() => {});
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });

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
          overflow: "hidden",
        }}
      >
        <Text style={{ fontSize: Math.round(size * 0.35), fontWeight: "500", color: ink.fg, letterSpacing: 0.2 }}>
          {initials}
        </Text>
        {src && avatarState(src) === "loaded" ? (
          <Image
            src={src}
            style={{
              position: "absolute",
              width: size,
              height: size,
              objectFit: "cover",
            }}
          />
        ) : src && avatarState(src) !== "failed" ? (
          // Loaded in the background, over the initials: a failure leaves the
          // tint standing, which is the fallback everywhere else too. Zero-size
          // until it is up, so a slow picture never shows half a face. The state
          // is module scope (`../avatar`): this body re-runs on every render.
          <Image
            src={src}
            style={{ width: 0, height: 0 }}
            onLoad={() => whenAvatar(src, true)}
            onError={() => whenAvatar(src, false)}
          />
        ) : null}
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
