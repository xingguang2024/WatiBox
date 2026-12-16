import { Text, View } from "nsh";
import { Tooltip } from "nsh/base";
import { palette } from "../theme";
import { MOTION } from "../motion";
import type { Channel } from "../types";
import { Avatar } from "./Avatar";

/** The faces, stacked the way the menu bar shows them: each overlaps the next,
 *  ringed in the panel's own colour, with the channel's name on hover. */
export function ChannelRail(props: {
  channels: Channel[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const p = palette();

  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Each of={props.channels.slice(0, 6)} key={(c) => c.id}>
        {(channel, index) => {
          const c = channel();
          return (
            <View
              tooltip={
                <Tooltip
                  style={{
                    backgroundColor: p.text,
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 7,
                  }}
                >
                  <Text style={{ fontSize: 11, color: p.surface }}>{c.name}</Text>
                </Tooltip>
              }
              onPress={() => props.onSelect(c.id)}
              style={{
                marginLeft: index() === 0 ? 0 : -6,
                zIndex: 20 - index(),
                borderRadius: 999,
                borderWidth: 2,
                borderColor: p.surface,
                backgroundColor: p.surface,
                cursor: "pointer",
                opacity: c.status === "solved" ? 0.55 : 1,
                transitionProperty: "transform, opacity",
                transitionDuration: MOTION.fast,
                transitionTimingFunction: MOTION.ease,
              }}
              hoverStyle={{ transform: "scale(1.12)", marginLeft: index() === 0 ? 0 : -3 }}
              activeStyle={{ transform: "scale(0.95)" }}
            >
              <Avatar
                name={c.name}
                hue={c.hue}
                size={28}
                channel={c.type}
                uri={c.avatarUrl}
                file={c.avatarFile}
                selected={props.selectedId === c.id}
              />
            </View>
          );
        }}
      </Each>
    </View>
  );
}
