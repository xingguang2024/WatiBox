import { colorScheme, effect, ErrorBoundary, keymap, mount, Scroll, signal, Text, View, wakeCount } from "nsh";
import { Application, displays, GlobalShortcut, isAvailable, Menu, Window } from "nsh/desktop";
import type { WindowRef } from "nsh/desktop";
import { sessionLost } from "./src/api";
import { clearFaces, pollFaceClick, refreshFaceCount, shakeFace, syncFaces } from "./src/faces";
import { FILTERS } from "./src/filters";
import { isRtl, tf, t } from "./src/i18n";
import { loadSettings } from "./src/settings";
import { cancelList, clearSearch, disconnect, hasOlder, listToken, loadCounts, loadMoreList, renewIfDue, runSearch, searchHits } from "./src/live";
import { Input, Tooltip } from "nsh/base";
import { log, messageOf } from "./src/log";
import { MOTION, MOTION as M } from "./src/motion";
import { signalrConnected } from "./src/signalr";
import { connect as connectLive, loadFirstPage, openThread, refreshList } from "./src/live";
import { loadSession } from "./src/session";
import { WatiAIChat, WatiAIRow } from "./src/ui/WatiAI";
import { openAIChat, resetAI } from "./src/watiAI";
import { ChannelList } from "./src/ui/ChannelList";
import { ChannelRail } from "./src/ui/ChannelRail";
import { ChannelBadge } from "./src/ui/ChannelBadge";
import { Chat } from "./src/ui/Chat";
import { SettingsSheet } from "./src/ui/SettingsSheet";
import {
  backToList,
  channelAt,
  channels,
  currentChannel,
  channelFilter,
  demoCounts,
  filter,
  filterCounts,
  visibleChannels,
  listError,
  listLoading,
  live,
  openChannel,
  selectedId,
  totalUnread,
  view,
} from "./src/state";
import { applySystemScheme, palette, scheme, surfaceFor } from "./src/theme";
import { CHANNEL_LABEL, type ChannelType } from "./src/types";

const PANEL_WIDTH = 392;
const PANEL_HEIGHT = 560;

/** The order the platform chips sit in, whatever order the list arrives in. */
const CHANNEL_ORDER: ChannelType[] = ["whatsapp", "instagram", "messenger", "tiktok", "webchat", "rcs"];

/** The platforms this inbox actually serves: no chip for a channel nobody writes on. */
function presentChannels(): ChannelType[] {
  const seen = new Set(channels().map((channel) => channel.type));
  return CHANNEL_ORDER.filter((type) => seen.has(type));
}

const sheet = signal(false);
/** Why the settings sheet opened on its own: a session that ended, a connect that failed. */
const sheetReason = signal("");

let panelRef: WindowRef | null = null;
let panelOpen = false;
let hideTimer: number | undefined;
/** Drives the card's open/close motion: false fades it out, then the window hides. */
const panelShown = signal(true);
let lastBlurAt = 0;

const seenUnread = new Map<string, number>();
let unreadPrimed = false;

type Anchor = { origin: { x: number; y: number }; size: { width: number; height: number } } | null;

/** Place the panel under the tray icon, kept inside the display. */
function place(anchor: Anchor): void {
  const w = panelRef;
  if (!w) return;

  const ds = displays();
  const screen = ds.find((d) => d.primary)?.visibleBounds ?? ds[0]?.visibleBounds;
  // No display (asleep, waking): keep the window where it is rather than
  // writing a frame computed from nothing.
  if (!screen) return;

  const num = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback);

  let x = 12;
  let y = 40;
  if (anchor) {
    // Centre the panel under the face (or the tray icon), not flush with its right edge.
    x = num(anchor.origin.x, 12) + num(anchor.size.width, 0) / 2 - PANEL_WIDTH / 2;
    y = num(anchor.origin.y, 40) + num(anchor.size.height, 0) + 6;
  }

  x = Math.max(screen.origin.x + 8, Math.min(x, screen.origin.x + screen.size.width - PANEL_WIDTH - 8));
  y = Math.max(screen.origin.y + 8, Math.min(y, screen.origin.y + screen.size.height - PANEL_HEIGHT - 8));
  w.setBounds({ origin: { x, y }, size: { width: PANEL_WIDTH, height: PANEL_HEIGHT } });
}

function showPanel(anchor: Anchor): void {
  const w = panelRef;
  if (!w) return;

  if (hideTimer !== undefined) {
    clearTimeout(hideTimer);
    hideTimer = undefined;
  }

  place(anchor);
  w.show();
  w.focus();
  panelOpen = true;

  // A hidden window does not render, so the card is still at its closed state
  // when it appears: flip it one frame later and the transition has somewhere
  // to go.
  setTimeout(() => {
    if (panelOpen) panelShown.set(true);
  }, 16);
}

function hidePanel(): void {
  const w = panelRef;
  if (!w || !panelOpen) return;

  panelOpen = false;
  lastBlurAt = Date.now();
  panelShown.set(false);

  // Let the fade finish before the window goes: hiding first would cut it off.
  hideTimer = setTimeout(() => {
    hideTimer = undefined;
    if (!panelOpen) w.hide();
  }, MOTION.fast + 40);
}

function onTrayClick(anchor: Anchor): void {
  if (panelOpen) {
    hidePanel();
    return;
  }
  // The click that took the focus away from an open panel also arrives here;
  // don't reopen on it.
  if (Date.now() - lastBlurAt < 250) return;
  showPanel(anchor);
}

const search = signal("");

function ListPane() {
  const p = palette();
  const unread = totalUnread();

  return (
    <View style={{ flex: 1 }}>
      <View
        desktop={{ windowDrag: true }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingLeft: 12,
          paddingRight: 10,
          height: 51,
          borderBottomWidth: 1,
          borderColor: p.hair,
        }}
      >
        <ChannelRail channels={channels()} selectedId={selectedId()} onSelect={open} />
        <View style={{ flex: 1 }} />
        <Text style={{ fontSize: 10, color: p.faint }}>{unread > 0 ? tf("app.unread", { n: unread }) : ""}</Text>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
          paddingHorizontal: 12,
          paddingTop: 5,
          paddingBottom: 3,
        }}
      >
        {channelFilter() !== null ? (
          <View
            testID="channel-filter-all"
            onPress={() => channelFilter.set(null)}
            style={{
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 8,
              backgroundColor: p.chip,
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: p.hair }}
          >
            <Text style={{ fontSize: 10.5, color: p.sub }}>{t("filter.all")}</Text>
          </View>
        ) : null}

        {presentChannels().map((type) => {
          const active = channelFilter() === type;
          return (
            <View
              testID={`channel-filter-${type}`}
              accessibilityLabel={CHANNEL_LABEL[type]}
              tooltip={
                // The same bubble the rail's faces use, so the two rows agree.
                <Tooltip
                  style={{
                    backgroundColor: p.text,
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 7,
                  }}
                >
                  <Text style={{ fontSize: 11, color: p.surface }}>{CHANNEL_LABEL[type]}</Text>
                </Tooltip>
              }
              onPress={() => channelFilter.set(active ? null : type)}
              style={{
                padding: 1.5,
                borderRadius: 13,
                borderWidth: 1.5,
                borderColor: active ? p.accent : "transparent",
                opacity: active || channelFilter() === null ? 1 : 0.55,
                cursor: "pointer",
                transform: "scale(1)",
                transitionProperty: "border-color, opacity, transform",
                transitionDuration: MOTION.fast,
                transitionTimingFunction: MOTION.ease,
              }}
              hoverStyle={{ transform: "scale(1.08)" }}
              activeStyle={{ transform: "scale(0.94)" }}
            >
              <ChannelBadge type={type} size={18} ring={p.surface} />
            </View>
          );
        })}
      </View>

      <Scroll
        horizontal
        scrollbar={false}
        style={{ height: 30, flexGrow: 0 }}
        contentStyle={{ gap: 6, paddingHorizontal: 12, paddingVertical: 6 }}
      >
        <View style={{ flexDirection: "row", gap: 6 }}>
          {FILTERS.map((item) => {
            const active = filter() === item.id;
            return (
              <View
                onPress={() => filter.set(item.id)}
                style={{
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                  borderRadius: 8,
                  backgroundColor: active ? p.accentSoft : p.chip,
                  cursor: "pointer",
                  transform: "scale(1)",
                  transitionProperty: "background-color, transform",
                  transitionDuration: MOTION.fast,
                  transitionTimingFunction: MOTION.ease,
                }}
                hoverStyle={{ transform: "scale(1.04)" }}
                activeStyle={{ transform: "scale(0.96)" }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Text style={{ fontSize: 10.5, color: active ? p.accent : p.sub }}>{t(item.labelKey)}</Text>
                  {filterCounts()[item.id] ? (
                    <Text style={{ fontSize: 9.5, color: active ? p.accent : p.faint }}>
                      {filterCounts()[item.id]}
                    </Text>
                  ) : null}
                </View>
              </View>
            );
          })}

        </View>
      </Scroll>

      <View style={{ height: 1, backgroundColor: p.hair }} />

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 12,
          paddingVertical: 4,
          borderBottomWidth: 1,
          borderColor: p.hair,
        }}
      >
        <Input
          value={search()}
          onChange={(e) => {
            search.set(e.value);
            // Debounced inside; one round trip per pause in typing.
            runSearch(e.value);
          }}
          placeholder={t("app.search")}
          style={{ flex: 1, fontSize: 11.5, color: p.text }}
        />
        {search().length > 0 ? (
          <View
            onPress={() => {
              search.set("");
              clearSearch();
            }}
            style={{ cursor: "pointer", paddingHorizontal: 2 }}
          >
            <Text style={{ fontSize: 10, color: p.faint }}>✕</Text>
          </View>
        ) : null}
      </View>

      <WatiAIRow onOpen={() => {
        selectedId.set(null);
        view.set("ai");
        void openAIChat();
      }} />

      {live() && channels().length === 0 && (listLoading() || listError()) ? (
        <View style={{ paddingHorizontal: 18, paddingVertical: 16, gap: 8 }}>
          <Text style={{ fontSize: 12, lineHeight: 17, color: p.sub }}>
            {listLoading() ? t("list.loading") : listError()}
          </Text>
          {listLoading() ? null : (
            <View
              testID="list-retry"
              onPress={() => void loadFirstPage()}
              style={{
                alignSelf: "flex-start",
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: 8,
                backgroundColor: p.accentSoft,
                cursor: "pointer",
              }}
              hoverStyle={{ opacity: 0.8 }}
            >
              <Text style={{ fontSize: 11, fontWeight: "600", color: p.accent }}>{t("list.retry")}</Text>
            </View>
          )}
        </View>
      ) : null}

      {searchHits()?.length === 0 ? (
        <View style={{ padding: 18, gap: 4 }}>
          <Text style={{ fontSize: 12, color: p.sub }}>{t("app.noMatch")}</Text>
          <Text style={{ fontSize: 10.5, color: p.faint }}>{t("app.noMatchHint")}</Text>
        </View>
      ) : (
        <ChannelList
          channels={searchHits() ?? visibleChannels()}
          onOpen={(id) => {
            search.set("");
            clearSearch();
            open(id);
          }}
        />
      )}

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: 13,
          height: 28,
          borderTopWidth: 1,
          borderColor: p.hair,
        }}
      >
        <Text style={{ fontSize: 9.5, color: p.faint }}>
          {live() ? tf("app.channels", { n: channels().length }) : t("app.demo")}
        </Text>
        <View style={{ flex: 1 }} />
        {listToken() ? (
          <View onPress={() => void loadMoreList().catch(() => {})} style={{ cursor: "pointer", paddingRight: 10 }}>
            <Text style={{ fontSize: 9.5, color: p.accent }}>{t("app.loadMore")}</Text>
          </View>
        ) : null}
        <View
          testID="settings-button"
          onPress={() => {
            sheetReason.set("");
            sheet.set(true);
          }}
          style={{
            width: 22,
            height: 22,
            borderRadius: 11,
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            transform: "scale(1)",
            transitionProperty: "background-color, transform",
            transitionDuration: MOTION.fast,
            transitionTimingFunction: MOTION.ease,
          }}
          hoverStyle={{ backgroundColor: p.chip, transform: "scale(1.08)" }}
          activeStyle={{ transform: "scale(0.94)" }}
        >
          <Text style={{ fontSize: 13, color: p.sub, marginTop: -1 }}>⚙</Text>
        </View>
      </View>
    </View>
  );
}

function Panel() {
  const p = palette();
  const active = view() === "chat" ? currentChannel() : null;

  return (
    <View style={{ flex: 1, backgroundColor: isAvailable ? "transparent" : canvasColor(), padding: isAvailable ? 0 : 12 }}>
      <View
        testID="panel-card"
        macos={{ backdrop: { material: "popover", blending: "behindWindow", state: "active" } }}
        style={{
          flex: 1,
          direction: isRtl() ? "rtl" : "ltr",
          // The card paints itself: a transparent window with only a translucent
          // layer over the material goes black wherever that layer does not draw.
          backgroundColor: surfaceFor(active ? active.hue : null),
          // Opening from the tray: the card settles down from just under it.
          opacity: panelShown() ? 1 : 0,
          transform: panelShown() ? "scale(1) translateY(0px)" : "scale(0.975) translateY(-5px)",
          transformOrigin: "top center",
          transitionProperty: "opacity, transform",
          transitionDuration: M.fast,
          transitionTimingFunction: M.ease,
          // No stroke: the window's own shadow is the edge (a 1pt rim reads
          // as a black frame around the popover).
          borderRadius: 16,
          overflow: "hidden",
        }}
      >
        {/* A render that throws would otherwise take the whole window down with
            nothing shown; the boundary keeps the shell and says what happened. */}
        <ErrorBoundary
          fallback={(error, reset) => (
            <View style={{ flex: 1, padding: 20, gap: 10, alignItems: "flex-start", justifyContent: "center" }}>
              <Text style={{ fontSize: 12, fontWeight: "600", color: p.danger }}>{t("app.crashed")}</Text>
              <Text style={{ fontSize: 10.5, lineHeight: 15, color: p.sub }}>{messageOf(error)}</Text>
              <View
                onPress={reset}
                style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: p.accentSoft, cursor: "pointer" }}
              >
                <Text style={{ fontSize: 11, fontWeight: "600", color: p.accent }}>{t("app.restartPanel")}</Text>
              </View>
            </View>
          )}
        >
          {view() === "ai" ? (
            <WatiAIChat onBack={backToList} onSettings={() => { sheetReason.set(""); sheet.set(true); }} />
          ) : view() === "chat" ? <Chat onBack={backToList} /> : <ListPane />}
          {sheet() ? <SettingsSheet reason={sheetReason()} onClose={() => sheet.set(false)} /> : null}
        </ErrorBoundary>
      </View>
    </View>
  );
}

function App() {
  // One scheme for the whole app: a window's content cannot read
  // `colorScheme()` itself (it disagrees with the app on the web host).
  effect(() => applySystemScheme(colorScheme()));

  // Preferences (language, theme) come back before the first real draw.
  effect(() => {
    void loadSettings();
  });

  // Reuse the last session on launch; if it is stale, stay on demo data and
  // let the footer's connect sheet take over — with the reason on it, so a
  // stale token is not a silent failure.
  effect(() => {
    let cancelled = false;
    (async () => {
      const saved = await loadSession();
      if (!saved || cancelled) return;
      try {
        await connectLive(saved);
      } catch (error) {
        // expired or unreachable: the demo list stays, the sheet says why
        log.warn("session", "saved session did not connect", error);
        if (!cancelled) {
          sheetReason.set(messageOf(error));
          sheet.set(true);
          showPanel(null);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  });

  // The token could not be refreshed (REST 401 twice, or the hub's AuthError
  // with nothing to refresh with): back to demo data and the connect sheet.
  effect(() => {
    const reason = sessionLost();
    if (!reason) return;
    log.warn("session", "session lost", reason);
    disconnect(true);
    sheetReason.set(reason);
    sheet.set(true);
    showPanel(null);
    sessionLost.set("");
  });

  effect(() => {
    if (!live()) resetAI();
  });

  // SignalR drives updates; the timer is only a safety net (and the only
  // source when the hub is down).
  effect(() => {
    if (!live()) return;
    const period = signalrConnected() ? 60_000 : 20_000;
    const id = setInterval(() => {
      refreshList().catch(() => {});
    }, period);
    return () => clearInterval(id);
  });

  // macOS can wake with no lifecycle change. Check immediately on each wake.
  effect(() => {
    if (!live()) return;
    const wakes = wakeCount();
    const check = () => {
      void renewIfDue().catch((error) => log.debug("session", "background renew failed", error));
    };
    // A random first offset, so panels sharing an expiry do not renew on the
    // same tick (the web app does the same across tabs).
    const offset = wakes > 0 ? 0 : Math.floor(Math.random() * 60_000);
    const first = setTimeout(check, offset);
    const id = setInterval(check, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  });
  // The status item lives outside the window's content, so it stays while the
  // panel hides: glyph, faces and the unread count are one item, drawn by the nshm.
  effect(() => {
    if (!isAvailable) return;
    const unread = totalUnread();
    syncFaces(channels(), unread);
  });

  // A face wiggles when its channel gains unread messages. The first run only
  // records the starting counts (connecting would otherwise shake them all).
  effect(() => {
    const list = channels();
    if (!unreadPrimed) {
      for (const channel of list) seenUnread.set(channel.id, channel.unread);
      unreadPrimed = true;
      return;
    }
    for (const channel of list) {
      const previous = seenUnread.get(channel.id) ?? 0;
      if (channel.unread > previous) shakeFace(channel.id);
      seenUnread.set(channel.id, channel.unread);
    }
  });

  // Chip counts: local in demo.
  effect(() => {
    if (live()) return;
    channels();
    filterCounts.set(demoCounts());
  });

  // …and on the same cadence as the list when live, not on every message.
  effect(() => {
    if (!live()) return;
    const refresh = () => {
      loadCounts(FILTERS.map((item) => item.id))
        .then((counts) => filterCounts.set(counts))
        .catch(() => {});
    };
    refresh();
    const timer = setInterval(refresh, 20_000);
    return () => clearInterval(timer);
  });

  // Switching a filter re-reads the list with that `filterType`; the request
  // for the filter before it is cancelled, not left to land on the wrong list.
  effect(() => {
    filter();
    if (live()) refreshList().catch(() => {});
    return () => cancelList();
  });

  // Menu-bar clicks arrive through the nshm's queue. An empty poll is one
  // FFI call, so the cadence can stay tight at all times: a click lands in
  // the panel within a frame or two instead of up to a third of a second.
  effect(() => {
    if (!isAvailable) return;
    let timer: number | undefined;
    const tick = () => {
      refreshFaceCount();
      const click = pollFaceClick();
      schedule(50);
      if (!click) return;
      const anchor = { origin: { x: click.x, y: click.y }, size: { width: click.w, height: click.h } };

      // The glyph opens the panel without changing channel; the secondary click
      // pops the app menu under the strip.
      if (click.id === "menu") {
        void Menu.popup(
          [
            { label: t("app.openInbox"), onSelect: () => onTrayClick(null) },
            null,
            { label: t("app.quit"), onSelect: () => Application.quit() },
          ],
          { x: click.x + 8, y: click.y + click.h },
        );
        return;
      }
      if (click.id === "tray") {
        // The glyph is the inbox: it always comes back to the conversation
        // list (a chat left open is not what "open the inbox" means).
        if (panelOpen) {
          hidePanel();
        } else {
          backToList();
          showPanel(anchor);
        }
        return;
      }
      // The click that dismissed the panel also arrives here; a second click on
      // the same face means "close", not "reopen".
      if (!panelOpen && Date.now() - lastBlurAt < 250 && selectedId() === click.id) return;
      if (panelOpen && selectedId() === click.id) {
        hidePanel();
        return;
      }
      if (panelOpen) place(anchor);
      else showPanel(anchor);
      open(click.id);
    };
    const schedule = (ms: number) => {
      timer = setTimeout(tick, ms);
    };
    schedule(80);
    return () => {
      if (timer !== undefined) clearTimeout(timer);
    };
  });

  effect(() => () => clearFaces());

  effect(() => {
    if (!isAvailable) return;
    GlobalShortcut.register("alt+space", () => onTrayClick(null));
    return () => GlobalShortcut.unregisterAll();
  });

  effect(() => {
    const offEscape = keymap.bind("escape", () => {
      if (!panelOpen) return;
      if (view() !== "list") backToList();
      else hidePanel();
    });

    const offNumbers = keymap.bind({
      "1": () => jump(0),
      "2": () => jump(1),
      "3": () => jump(2),
      "4": () => jump(3),
      "5": () => jump(4),
      "6": () => jump(5),
    });

    const offConnect = keymap.bind("mod+shift+i", () => sheet.set(!sheet()));

    return () => {
      offEscape();
      offNumbers();
      offConnect();
    };
  });

  return (
    <Window
      id="panel"
      kind="popup"
      ref={(w) => {
        panelRef = w;
        w.on("focusChange", (event) => {
          if (!event.focused) hidePanel();
        });
      }}
      defaultOpen
      defaultSize={{ width: PANEL_WIDTH, height: PANEL_HEIGHT }}
      minSize={{ width: PANEL_WIDTH, height: PANEL_HEIGHT }}
      maxSize={{ width: PANEL_WIDTH, height: PANEL_HEIGHT }}
      titleBar={{ style: "hidden" }}
      frame="none"
      backdrop="none"
      transparent
      resizable={false}
      maximizable={false}
      movable
      closable={false}
      closeOnBlur={false}
      closeOnEscape={false}
      level="floating"
      shadow
    >
      {/* Re-mount on a scheme change: the window's content cannot read
          `colorScheme()` itself, so it takes the value from here. */}
      <Each of={[scheme()]} key={(s) => s}>
        {() => <Panel />}
      </Each>
    </Window>
  );
}

function jump(index: number): void {
  if (!panelOpen || view() !== "list") return;
  const channel = channelAt(index);
  if (channel) openChannel(channel.id);
}

/** Opens a channel, and fetches its thread when the panel is live. */
function open(id: string): void {
  openChannel(id);
  if (live()) {
    openThread(id).catch(() => {});
  } else {
    // Demo threads page too, so the scroll can be tried without a session.
    const channel = channels().find((c) => c.id === id);
    hasOlder.set((channel?.messages.length ?? 0) > 0);
  }
}

mount(() => <App />);


/** Behind the panel where the platform has no window material (the web target). */
function canvasColor(): string {
  return palette().canvas;
}