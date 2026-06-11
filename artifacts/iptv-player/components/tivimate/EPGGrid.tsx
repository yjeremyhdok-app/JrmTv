import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  NativeSyntheticEvent,
  NativeScrollEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Channel } from "@/utils/parsers";
import { XMLTVProgram } from "@/utils/xmltvParser";

/* ─── Grid constants ─────────────────────────────────────── */
const CHAN_COL_W = 184;
const ROW_H = 58;
const RULER_H = 40;
const MIN_PX = 4;
const TOTAL_MINS = 24 * 60;
const TOTAL_W = TOTAL_MINS * MIN_PX;
const TICK_MINS = 30;
const TICK_W = TICK_MINS * MIN_PX;

/* ─── Time helpers ───────────────────────────────────────── */
function getMidnight(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}
function msToX(ms: number, midnight: number): number {
  return ((ms - midnight) / 60000) * MIN_PX;
}
function msToW(ms: number): number {
  return (ms / 60000) * MIN_PX;
}
function fmtTime(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/* ─── Progress of current program ───────────────────────── */
function progPct(prog: XMLTVProgram): number {
  const now = Date.now();
  if (now <= prog.startTime) return 0;
  if (now >= prog.endTime) return 100;
  return ((now - prog.startTime) / (prog.endTime - prog.startTime)) * 100;
}

/* ─── Context menu ───────────────────────────────────────── */
interface ContextMenuProps {
  channel: Channel | null;
  program: XMLTVProgram | null;
  onClose: () => void;
  onFavorite: () => void;
  isFavorite: boolean;
  accentColor: string;
}
function ContextMenu({ channel, program, onClose, onFavorite, isFavorite, accentColor }: ContextMenuProps) {
  if (!channel) return null;
  return (
    <Pressable style={cm.backdrop} onPress={onClose}>
      <View style={cm.menu} onStartShouldSetResponder={() => true}>
        <View style={cm.searchRow}>
          <Feather name="search" size={14} color="#5a6b7c" />
          <Text style={cm.searchText}>Search</Text>
        </View>
        <View style={cm.menuDivider} />
        <TouchableOpacity style={cm.menuRow} onPress={onClose}>
          <Feather name="settings" size={14} color="#5a6b7c" />
          <Text style={cm.menuLabel}>Settings</Text>
        </TouchableOpacity>
        {program && (
          <>
            <View style={cm.sectionHeader}>
              <Text style={[cm.sectionTitle, { color: accentColor }]} numberOfLines={1}>{program.title}</Text>
            </View>
            <TouchableOpacity style={cm.menuRow} onPress={onClose}>
              <Feather name="external-link" size={14} color="#c8d4e0" />
              <Text style={cm.menuLabel}>Open in external player</Text>
            </TouchableOpacity>
            <TouchableOpacity style={cm.menuRow} onPress={onClose}>
              <Feather name="info" size={14} color="#c8d4e0" />
              <Text style={cm.menuLabel}>Program description</Text>
            </TouchableOpacity>
          </>
        )}
        <View style={cm.sectionHeader}>
          <Text style={[cm.sectionTitle, { color: accentColor }]} numberOfLines={1}>{channel.name}</Text>
        </View>
        <TouchableOpacity style={cm.menuRow} onPress={() => { onFavorite(); onClose(); }}>
          <Feather name="star" size={14} color={isFavorite ? accentColor : "#c8d4e0"} />
          <Text style={[cm.menuLabel, isFavorite && { color: accentColor }]}>
            {isFavorite ? "Remove from Favorites" : "Add to Favorites"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={cm.menuRow} onPress={onClose}>
          <Feather name="slash" size={14} color="#ef4444" />
          <Text style={[cm.menuLabel, { color: "#ef4444" }]}>Block channel</Text>
        </TouchableOpacity>
      </View>
    </Pressable>
  );
}

/* ─── Time ruler content (used inside synced ruler scroll) ── */
function TimeRulerContent({ midnight, currentX }: { midnight: number; currentX: number }) {
  const ticks = useMemo(() => {
    const result: { x: number; label: string }[] = [];
    for (let m = 0; m < TOTAL_MINS; m += TICK_MINS) {
      result.push({ x: m * MIN_PX, label: fmtTime(midnight + m * 60000) });
    }
    return result;
  }, [midnight]);

  return (
    <View style={{ width: TOTAL_W, height: RULER_H, position: "relative", backgroundColor: "#0e0f1a" }}>
      {ticks.map(({ x, label }) => (
        <View key={x} style={[ruler.tick, { left: x }]}>
          <Text style={ruler.tickLabel}>{label}</Text>
          <View style={ruler.tickLine} />
        </View>
      ))}
      {currentX >= 0 && currentX <= TOTAL_W && (
        <View style={[ruler.nowDot, { left: currentX }]}>
          <View style={ruler.nowDotInner} />
        </View>
      )}
    </View>
  );
}

/* ─── Safe logo image: shows text fallback on CORS / broken URL ─ */
function ChannelLogoImage({
  uri,
  name,
}: {
  uri: string;
  name: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) {
    return (
      <View style={ch.logoFallback}>
        <Text style={ch.logoText}>{name.slice(0, 2).toUpperCase()}</Text>
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={ch.logo}
      contentFit="contain"
      onError={() => setFailed(true)}
    />
  );
}

/* ─── Channel info cell ──────────────────────────────────── */
function ChannelCell({
  channel,
  index,
  isPlaying,
  accentColor,
  onPress,
}: {
  channel: Channel;
  index: number;
  isPlaying: boolean;
  accentColor: string;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      style={[ch.cell, isPlaying && { backgroundColor: `${accentColor}18` }]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <Text style={ch.num}>{index + 1}</Text>
      <ChannelLogoImage uri={channel.logo ?? ""} name={channel.name} />
      <View style={ch.nameWrap}>
        <Text style={[ch.name, isPlaying && { color: "#e8edf2" }]} numberOfLines={2}>
          {channel.name}
        </Text>
      </View>
      {isPlaying && <Feather name="play" size={10} color={accentColor} />}
    </TouchableOpacity>
  );
}

/* ─── Program cell ───────────────────────────────────────── */
function ProgramCell({
  prog,
  midnight,
  isCurrent,
  accentColor,
  onPress,
  onLongPress,
}: {
  prog: XMLTVProgram;
  midnight: number;
  isCurrent: boolean;
  accentColor: string;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const x = msToX(prog.startTime, midnight);
  const w = Math.max(msToW(prog.endTime - prog.startTime), 2);
  const pct = isCurrent ? progPct(prog) : 0;

  return (
    <TouchableOpacity
      style={[
        pc.cell,
        { left: x, width: w - 2 },
        isCurrent && { backgroundColor: "#1e2d4a", borderColor: `${accentColor}66` },
      ]}
      onPress={onPress}
      onLongPress={onLongPress}
      activeOpacity={0.75}
    >
      {w > 40 && (
        <Text style={pc.title} numberOfLines={1}>{prog.title}</Text>
      )}
      {isCurrent && (
        <View style={pc.progressBg}>
          <View style={[pc.progressFill, { width: `${pct}%` as any, backgroundColor: accentColor }]} />
        </View>
      )}
    </TouchableOpacity>
  );
}

/* ─── No-info placeholder ───────────────────────────────── */
function NoInfoStrip() {
  const ticks = useMemo(() => {
    const result: number[] = [];
    for (let m = 0; m < TOTAL_MINS; m += TICK_MINS) result.push(m);
    return result;
  }, []);
  return (
    <>
      {ticks.map((m) => (
        <View key={m} style={[ni.cell, { left: m * MIN_PX, width: TICK_W - 2 }]}>
          <Text style={ni.text}>No information</Text>
        </View>
      ))}
    </>
  );
}

/* ─── Main EPGGrid ───────────────────────────────────────── */
export interface EPGGridProps {
  channels: Channel[];
  epgPrograms: Record<string, XMLTVProgram[]>;
  currentChannelId: string | null;
  accentColor?: string;
  favoriteIds?: string[];
  onChannelPress: (channel: Channel) => void;
  onToggleFavorite?: (channelId: string) => void;
}

export function EPGGrid({
  channels,
  epgPrograms,
  currentChannelId,
  accentColor = "#3B82F6",
  favoriteIds = [],
  onChannelPress,
  onToggleFavorite,
}: EPGGridProps) {
  const midnight = useMemo(() => getMidnight(), []);
  const [now, setNow] = useState(Date.now());
  const [contextMenu, setContextMenu] = useState<{
    channel: Channel;
    program: XMLTVProgram | null;
  } | null>(null);

  // Scroll refs
  const leftScrollRef = useRef<ScrollView>(null);
  const rulerScrollRef = useRef<ScrollView>(null);
  const mainHScrollRef = useRef<ScrollView>(null);
  const mainVScrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const currentX = useMemo(() => msToX(now, midnight), [now, midnight]);
  const initScrollLeft = useMemo(() => Math.max(0, currentX - 30 * MIN_PX), [currentX]);

  // Scroll to current time on mount
  useEffect(() => {
    const t = setTimeout(() => {
      mainHScrollRef.current?.scrollTo({ x: initScrollLeft, animated: false });
      rulerScrollRef.current?.scrollTo({ x: initScrollLeft, animated: false });
    }, 150);
    return () => clearTimeout(t);
  }, [initScrollLeft]);

  // Sync horizontal scroll → ruler
  const onHorizontalScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      rulerScrollRef.current?.scrollTo({
        x: e.nativeEvent.contentOffset.x,
        animated: false,
      });
    },
    []
  );

  // Sync vertical scroll → left channel list
  const onVerticalScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      leftScrollRef.current?.scrollTo({
        y: e.nativeEvent.contentOffset.y,
        animated: false,
      });
    },
    []
  );

  const getProgs = useCallback(
    (channel: Channel): XMLTVProgram[] => {
      if (channel.tvgId) {
        const byId = epgPrograms[channel.tvgId.toLowerCase()];
        if (byId?.length) return byId;
      }
      return epgPrograms[channel.name.toLowerCase()] ?? [];
    },
    [epgPrograms]
  );

  const dateLabel = new Date(midnight).toLocaleDateString("en", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  if (channels.length === 0) {
    return (
      <View style={grid.empty}>
        <Feather name="tv" size={40} color="#2a3040" />
        <Text style={grid.emptyTitle}>No channels</Text>
        <Text style={grid.emptyText}>Select a playlist or group from the left panel.</Text>
      </View>
    );
  }

  return (
    <View style={grid.root}>
      {/* ── LEFT COLUMN: frozen channel names ── */}
      <View style={grid.leftCol}>
        {/* Corner cell – aligns with the time ruler */}
        <View style={grid.cornerCell}>
          <Text style={ruler.dateLabel}>{dateLabel}</Text>
        </View>
        {/* Channel list – driven by right panel's vertical scroll */}
        <ScrollView
          ref={leftScrollRef}
          scrollEnabled={false}
          showsVerticalScrollIndicator={false}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 0 }}
        >
          {channels.map((channel, idx) => (
            <ChannelCell
              key={channel.id}
              channel={channel}
              index={idx}
              isPlaying={channel.id === currentChannelId}
              accentColor={accentColor}
              onPress={() => onChannelPress(channel)}
            />
          ))}
        </ScrollView>
      </View>

      {/* ── RIGHT: time ruler + scrollable program grid ── */}
      <View style={grid.rightPanel}>
        {/* Frozen time ruler – synced horizontally to the program scroll */}
        <View style={grid.rulerRow}>
          <ScrollView
            ref={rulerScrollRef}
            horizontal
            scrollEnabled={false}
            showsHorizontalScrollIndicator={false}
            style={{ flex: 1 }}
          >
            <TimeRulerContent midnight={midnight} currentX={currentX} />
          </ScrollView>
        </View>

        {/* Program grid: horizontal outer + vertical inner */}
        <ScrollView
          ref={mainHScrollRef}
          horizontal
          bounces={false}
          showsHorizontalScrollIndicator={Platform.OS === "web"}
          onScroll={onHorizontalScroll}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
        >
          <ScrollView
            ref={mainVScrollRef}
            bounces={false}
            showsVerticalScrollIndicator={false}
            onScroll={onVerticalScroll}
            scrollEventThrottle={16}
            nestedScrollEnabled
            style={{ width: TOTAL_W }}
          >
            {channels.map((channel) => {
              const progs = getProgs(channel);
              const isPlaying = channel.id === currentChannelId;
              return (
                <View
                  key={channel.id}
                  style={[
                    grid.progRow,
                    isPlaying && { backgroundColor: `${accentColor}0d` },
                  ]}
                >
                  {progs.length === 0 ? (
                    <NoInfoStrip />
                  ) : (
                    progs.map((prog) => {
                      const isCurrent = now >= prog.startTime && now < prog.endTime;
                      return (
                        <ProgramCell
                          key={`${prog.startTime}`}
                          prog={prog}
                          midnight={midnight}
                          isCurrent={isCurrent}
                          accentColor={accentColor}
                          onPress={() => onChannelPress(channel)}
                          onLongPress={() =>
                            setContextMenu({ channel, program: isCurrent ? prog : null })
                          }
                        />
                      );
                    })
                  )}
                  {/* Current-time vertical line */}
                  {currentX >= 0 && currentX <= TOTAL_W && (
                    <View style={[grid.timeLine, { left: currentX }]} />
                  )}
                </View>
              );
            })}
          </ScrollView>
        </ScrollView>
      </View>

      {/* Context menu overlay */}
      {contextMenu && (
        <ContextMenu
          channel={contextMenu.channel}
          program={contextMenu.program}
          onClose={() => setContextMenu(null)}
          onFavorite={() => onToggleFavorite?.(contextMenu.channel.id)}
          isFavorite={favoriteIds.includes(contextMenu.channel.id)}
          accentColor={accentColor}
        />
      )}
    </View>
  );
}

/* ─── Styles ─────────────────────────────────────────────── */
const BG = "#0b0c15";
const BG2 = "#0e0f1a";
const BORDER = "#1a1d2e";

const grid = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: BG,
    overflow: "hidden",
  },
  // Frozen left column
  leftCol: {
    width: CHAN_COL_W,
    borderRightWidth: 1,
    borderRightColor: BORDER,
    backgroundColor: BG2,
    overflow: "hidden",
  },
  cornerCell: {
    width: CHAN_COL_W,
    height: RULER_H,
    backgroundColor: BG2,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    alignItems: "center",
    justifyContent: "center",
  },
  // Right panel
  rightPanel: {
    flex: 1,
    overflow: "hidden",
  },
  rulerRow: {
    height: RULER_H,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    backgroundColor: BG2,
    overflow: "hidden",
  },
  // Program rows
  progRow: {
    width: TOTAL_W,
    height: ROW_H,
    position: "relative",
    borderBottomWidth: 1,
    borderBottomColor: "#13141f",
  },
  timeLine: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: "#ef4444",
    opacity: 0.8,
    zIndex: 5,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: BG,
  },
  emptyTitle: { fontSize: 16, fontWeight: "600", color: "#3a4555" },
  emptyText: { fontSize: 13, color: "#2a3040", textAlign: "center" },
});

const ruler = StyleSheet.create({
  dateLabel: { fontSize: 11, fontWeight: "600", color: "#4a5a6a" },
  tick: {
    position: "absolute",
    top: 0,
    width: TICK_W,
    height: RULER_H,
    justifyContent: "center",
    borderLeftWidth: 1,
    borderLeftColor: "#1a1d2e",
  },
  tickLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: "#5a6b7c",
    paddingLeft: 6,
  },
  tickLine: {
    position: "absolute",
    bottom: 0,
    left: 0,
    width: 1,
    height: 8,
    backgroundColor: "#2a3040",
  },
  nowDot: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 2,
    alignItems: "center",
    justifyContent: "flex-end",
    zIndex: 10,
  },
  nowDotInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#ef4444",
    marginBottom: -4,
  },
});

const ch = StyleSheet.create({
  cell: {
    width: CHAN_COL_W,
    height: ROW_H,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#13141f",
    backgroundColor: BG2,
  },
  num: {
    width: 24,
    fontSize: 11,
    fontWeight: "600",
    color: "#3a4a5a",
    textAlign: "right",
    flexShrink: 0,
  },
  logo: { width: 34, height: 22, borderRadius: 3, flexShrink: 0 },
  logoFallback: {
    width: 34,
    height: 22,
    borderRadius: 3,
    backgroundColor: "#1a1d2e",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  logoText: { fontSize: 9, fontWeight: "700", color: "#3a4a5a" },
  nameWrap: { flex: 1, minWidth: 0 },
  name: { fontSize: 12, fontWeight: "500", color: "#8899aa", lineHeight: 15 },
});

const pc = StyleSheet.create({
  cell: {
    position: "absolute",
    top: 4,
    bottom: 4,
    borderRadius: 4,
    backgroundColor: "#161928",
    borderWidth: 1,
    borderColor: "#1e2535",
    paddingHorizontal: 6,
    justifyContent: "center",
    overflow: "hidden",
  },
  title: { fontSize: 11, fontWeight: "500", color: "#7a8a9a" },
  progressBg: {
    position: "absolute",
    bottom: 3,
    left: 6,
    right: 6,
    height: 2,
    backgroundColor: "#1e2535",
    borderRadius: 1,
    overflow: "hidden",
  },
  progressFill: { height: 2, borderRadius: 1 },
});

const ni = StyleSheet.create({
  cell: {
    position: "absolute",
    top: 4,
    bottom: 4,
    borderRadius: 4,
    backgroundColor: "#0f1018",
    borderWidth: 1,
    borderColor: "#13141f",
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { fontSize: 10, color: "#2a3040" },
});

const cm = StyleSheet.create({
  backdrop: {
    position: "absolute",
    inset: 0,
    zIndex: 100,
  } as any,
  menu: {
    position: "absolute",
    right: 16,
    top: "50%",
    transform: [{ translateY: -140 }],
    width: 240,
    backgroundColor: "#141521",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#1e2535",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.6,
    shadowRadius: 20,
    elevation: 30,
    overflow: "hidden",
  } as any,
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  searchText: { fontSize: 13, color: "#5a6b7c" },
  menuDivider: { height: 1, backgroundColor: "#1e2535" },
  sectionHeader: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
  sectionTitle: { fontSize: 11, fontWeight: "700", letterSpacing: 0.5 },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  menuLabel: { fontSize: 13, color: "#c8d4e0" },
});
