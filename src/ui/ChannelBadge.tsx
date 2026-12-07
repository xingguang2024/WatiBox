// The channel a conversation comes from, as a small badge on its avatar:
// WhatsApp, Instagram, Messenger, TikTok, web chat or RCS.

import { Image, View } from "nsh";
import instagram from "../../assets/channels/instagram.svg";
import messenger from "../../assets/channels/messenger.svg";
import rcs from "../../assets/channels/rcs.svg";
import tiktok from "../../assets/channels/tiktok.svg";
import webchat from "../../assets/channels/webchat.svg";
import whatsapp from "../../assets/channels/whatsapp.svg";
import { palette } from "../theme";
import type { ChannelType } from "../types";

const ICONS = { whatsapp, instagram, messenger, tiktok, webchat, rcs };

/** Each platform's own colour, so the badge reads before the glyph does. */
const COLORS: Record<ChannelType, string> = {
  whatsapp: "#25D366",
  instagram: "#E1306C",
  messenger: "#0084FF",
  tiktok: "#141416",
  webchat: "#23A455",
  rcs: "#7A5CFA",
};

export function ChannelBadge(props: { type: ChannelType; size?: number; ring?: string }) {
  const p = palette();
  const size = props.size ?? 12;

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: COLORS[props.type],
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1.5,
        borderColor: props.ring ?? p.surface,
      }}
    >
      <Image
        src={ICONS[props.type]}
        style={{ width: Math.round(size * 0.62), height: Math.round(size * 0.62) }}
      />
    </View>
  );
}
