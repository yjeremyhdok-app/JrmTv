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
const CHAN_COL_W = 176;
const ROW_H = 58;
const RULER_H = 40;
const MIN_PX = 4; // 4 px per minute
const TOTAL_MINS = 24 * 60; // 1 day
const TOTAL_W = TOTAL_MINS * MIN_PX; // 5760 px
const TICK_MINS = 30; // ruler tick every 30 min
const TICK_W = TICK_MINS * MIN_PX; // 120 px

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

/* ─── Sticky style helper (web only) ────────────────────── */
function stickyTop(top: number) {
  if (Platform.OS !== "web") return {};
  return { position: "sticky", top, zIndex: 20 } as any;
}
function stickyLeft(left: number, zIndex = 10) {
  if (Platform.OS !== "web") return {};
  return { position: "sticky", left, zIndex, backgroundColor: "#111320" } as any;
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
              <Feather name="circle" size={14} color="#c8d4e0" />
              <Text style={cm.menuLabel}>Record</Text>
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
          <Feather name="tv" size={14} color="#c8d4e0" />
          <Text style={cm.menuLabel}>Assign EPG</Text>
        </TouchableOpacity>
        <TouchableOpacity style={cm.menuRow} onPress={onClose}>
          <Feather name="slash" size={14} color="#ef4444" />
          <Text style={[cm.menuLabel, { color: "#ef4444" }]}>Block channel</Text>
        </TouchableOpacity>
      </View>
    </Pressable>
  );
}

/* ─── Time ruler ─────────────────────────────────────────── */
function TimeRuler({ midnight, currentX }: { midnight: number; currentX: number }) {
  const ticks = useMemo(() => {
    const result = [];
    for (let m = 0; m < TOTAL_MINS; m += TICK_MINS) {
      result.push({ mins: m, x: m * MIN_PX, label: fmtTime(midnight + m * 60000) });
    }
    return result;
  }, [midnight]);

  const now = new Date(midnight);
  const dateLabel = now.toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric" });

  return (
    <View style={[ruler.row, stickyTop(0)]}>
      {/* Corner cell */}
      <View style={[ruler.corner, stickyLeft(0, 30)]}>
        <Text style={ruler.dateLabel}>{dateLabel}</Text>
      </View>
      {/* Ticks */}
      <View style={{ width: TOTAL_W, height: RULER_H, position: "relative" }}>
        {ticks.map(({ x, label }) => (
          <View key={x} style={[ruler.tick, { left: x }]}>
            <Text style={ruler.tickLabel}>{label}</Text>
            <View style={ruler.tickLine} />
          </View>
        ))}
        {/* Current time indicator in ruler */}
        {currentX >= 0 && currentX <= TOTAL_W && (
          <View style={[ruler.nowDot, { left: currentX }]}>
            <View style={ruler.nowDotInner} />
          </View>
        )}
      </View>
    </View>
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
      {channel.logo ? (
        <Image source={{ uri: channel.logo }} style={ch.logo} contentFit="contain" />
      ) : (
        <View style={ch.logoFallback}>
          <Text style={ch.logoText}>{channel.name.slice(0, 2).toUpperCase()}</Text>
        </View>
      )}
      <View style={ch.nameWrap}>
        <Text style={[ch.name, isPlaying && { color: "#e8edf2" }]} numberOfLines={2}>{channel.name}</Text>
      </View>
      {isPlaying && <Feather name="play" size={10} color={accentColor} style={{ marginRight: 4 }} />}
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
function NoInfoStrip({ accentColor }: { accentColor: string }) {
  const ticks = useMemo(() => {
    const result = [];
    for (let m = 0; m < TOTAL_MINS; m += TICK_MINS) {
      result.push(m);
    }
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

  // Update current time every 30 s
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const currentX = useMemo(() => msToX(now, midnight), [now, midnight]);

  // Initial scroll: 30 min before current time
  const initScrollLeft = useMemo(
    () => Math.max(0, currentX - 30 * MIN_PX),
    [currentX]
  );

  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    // Scroll to current time on mount
    setTimeout(() => {
      scrollRef.current?.scrollTo({ x: initScrollLeft, animated: false });
    }, 100);
  }, [initScrollLeft]);

  // Look up programs for a channel (try tvg-id first, then normalized name)
  const getProgs = useCallback(
    (channel: Channel): XMLTVProgram[] => {
      const byId = channel.tvgId
        ? epgPrograms[channel.tvgId.toLowerCase()]
        : undefined;
      if (byId?.length) return byId;
      return epgPrograms[channel.name.toLowerCase()] ?? [];
    },
    [epgPrograms]
  );

  // Get the program that spans a given timestamp for a channel
  const getProgramAt = useCallback(
    (channel: Channel, time: number): XMLTVProgram | null => {
      const list = getProgs(channel);
      return list.find((p) => p.startTime <= time && p.endTime > time) ?? null;
    },
    [getProgs]
  );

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
      {/* 2-D scrollable area ─ web: overflow:auto, native: ScrollView horizontal */}
      <ScrollView
        ref={scrollRef}
        horizontal
        style={grid.scroll}
        bounces={false}
        showsHorizontalScrollIndicator={Platform.OS === "web"}
        showsVerticalScrollIndicator={Platform.OS === "web"}
        nestedScrollEnabled
      >
        <View style={{ width: CHAN_COL_W + TOTAL_W }}>
          {/* ── Time ruler ── */}
          <TimeRuler midnight={midnight} currentX={CHAN_COL_W + currentX} />

          {/* ── Channel rows ── */}
          <ScrollView
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
          >
            {channels.map((channel, idx) => {
              const progs = getProgs(channel);
              const currentProg = getProgramAt(channel, now);
              const isPlaying = channel.id === currentChannelId;
              const isFav = favoriteIds.includes(channel.id);

              return (
                <View
                  key={channel.id}
                  style={[
                    grid.row,
                    isPlaying && { backgroundColor: `${accentColor}0d` },
                  ]}
                >
                  {/* Channel info – sticky left on web */}
                  <View style={[grid.chanCell, stickyLeft(0)]}>
                    <ChannelCell
                      channel={channel}
                      index={idx}
                      isPlaying={isPlaying}
                      accentColor={accentColor}
                      onPress={() => onChannelPress(channel)}
                    />
                  </View>

                  {/* Program cells */}
                  <View style={{ width: TOTAL_W, height: ROW_H, position: "relative" }}>
                    {progs.length === 0 ? (
                      <NoInfoStrip accentColor={accentColor} />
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
                </View>
              );
            })}
          </ScrollView>
        </View>
      </ScrollView>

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
const grid = StyleSheet.create({
  root: { flex: 1, position: "relative", backgroundColor: "#0b0c15" },
  scroll: { flex: 1 },
  row: {
    flexDirection: "row",
    height: ROW_H,
    borderBottomWidth: 1,
    borderBottomColor: "#13141f",
  },
  chanCell: {
    width: CHAN_COL_W,
    height: ROW_H,
    borderRightWidth: 1,
    borderRightColor: "#1a1d2e",
    backgroundColor: "#111320",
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
    backgroundColor: "#0b0c15",
  },
  emptyTitle: { fontSize: 16, fontWeight: "600", color: "#3a4555" },
  emptyText: { fontSize: 13, color: "#2a3040", textAlign: "center" },
});

const ruler = StyleSheet.create({
  row: {
    flexDirection: "row",
    height: RULER_H,
    backgroundColor: "#0e0f1a",
    borderBottomWidth: 1,
    borderBottomColor: "#1a1d2e",
  },
  corner: {
    width: CHAN_COL_W,
    height: RULER_H,
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: 1,
    borderRightColor: "#1a1d2e",
    backgroundColor: "#0e0f1a",
  },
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
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    gap: 6,
    overflow: "hidden",
  },
  num: {
    width: 22,
    fontSize: 11,
    fontWeight: "600",
    color: "#3a4a5a",
    textAlign: "right",
  },
  logo: { width: 36, height: 24, borderRadius: 3 },
  logoFallback: {
    width: 36,
    height: 24,
    borderRadius: 3,
    backgroundColor: "#1a1d2e",
    alignItems: "center",
    justifyContent: "center",
  },
  logoText: { fontSize: 9, fontWeight: "700", color: "#3a4a5a" },
  nameWrap: { flex: 1, overflow: "hidden" },
  name: { fontSize: 12, fontWeight: "500", color: "#8899aa", lineHeight: 16 },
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
    transform: [{ translateY: -160 }],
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
  menuDivider: { height: 1, backgroundColor: "#1e2535", marginHorizontal: 0 },
  sectionHeader: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 4,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  menuLabel: { fontSize: 13, color: "#c8d4e0" },
});
