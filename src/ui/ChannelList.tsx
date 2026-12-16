import { t } from "../i18n";
import { Scroll, Text, View } from "nsh";
import { listTime, preview } from "../format";
import { palette } from "../theme";
import { MOTION } from "../motion";
import type { Channel } from "../types";
import { Avatar } from "./Avatar";

export function ChannelList(props: { channels: Channel[]; onOpen: (id: string) => void }) {
  const p = palette();
  const total = props.channels.length;

  return (
    <Scroll style={{ flex: 1 }} scrollbar={false}>
      <Each of={props.channels} key={(c) => c.id}>
        {(channel, index) => {
          const c = channel();
          const i = index();
          const last = c.messages[c.messages.length - 1];
          const unread = c.unread > 0;
          const dim = c.status === "solved" ? 0.66 : 1;

          return (
            <View
              onPress={() => props.onOpen(c.id)}
              style={{
                position: "relative",
                paddingHorizontal: 12,
                cursor: "pointer",
                transitionProperty: "background-color",
                transitionDuration: MOTION.fast,
                transitionTimingFunction: MOTION.ease,
              }}
              hoverStyle={{ backgroundColor: p.chip }}
              activeStyle={{ backgroundColor: p.accentSoft }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 11,
                  paddingVertical: 9,
                }}
              >
                <View style={{ opacity: dim }}>
                  <Avatar name={c.name} hue={c.hue} size={34} channel={c.type} uri={c.avatarUrl} file={c.avatarFile} />
                </View>

                <View style={{ flex: 1, minWidth: 0, opacity: dim }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 13,
                        fontWeight: unread ? "600" : "500",
                        letterSpacing: -0.1,
                        color: p.text,
                      }}
                    >
                      {c.name}
                    </Text>
                    <Text style={{ fontSize: 10.5, color: p.faint }}>{last ? listTime(last.at) : ""}</Text>
                  </View>

                  <Text style={{ marginTop: 2, fontSize: 12, letterSpacing: -0.05, color: p.sub }}>
                    {last ? `${last.mine ? t("list.you") : ""}${preview(last.text, 28)}` : t("list.empty")}
                  </Text>
                </View>

                <View style={{ width: 8, alignItems: "center" }}>
                  {unread ? (
                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: p.accent }} />
                  ) : null}
                </View>
              </View>

              {i < total - 1 ? (
                <View
                  style={{
                    position: "absolute",
                    left: 57,
                    right: 12,
                    bottom: 0,
                    height: 1,
                    backgroundColor: p.hair,
                  }}
                />
              ) : null}
            </View>
          );
        }}
      </Each>
    </Scroll>
  );
}
