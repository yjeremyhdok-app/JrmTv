import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { parseXMLTV, XMLTVProgram } from "@/utils/xmltvParser";

export type { XMLTVProgram as EPGProgram };

/** Programs keyed by normalised channel id or display name (lowercase, trimmed) */
type EPGMap = Record<string, XMLTVProgram[]>;

interface EPGContextType {
  programs: EPGMap;
  loading: boolean;
  error: string | null;
  loadFromUrl: (url: string, force?: boolean) => Promise<void>;
  getPrograms: (channelId: string) => XMLTVProgram[];
  getCurrentProgram: (channelId: string) => XMLTVProgram | null;
  getNextProgram: (channelId: string) => XMLTVProgram | null;
  getProgramAt: (channelId: string, time: number) => XMLTVProgram | null;
}

const EPGContext = createContext<EPGContextType | null>(null);

const CACHE_KEY = "@iptv:epg_cache_v2";
const CACHE_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

interface CacheEntry {
  timestamp: number;
  programs: EPGMap;
}

function norm(id: string): string {
  return id.toLowerCase().trim();
}

/**
 * Build an EPGMap from parsed programs, indexed by every key that could
 * reasonably be used to look the channel up:
 *   • the raw channelId from <programme channel="...">
 *   • the display name from <channel><display-name>
 *   • a "slug" version: strip dots/underscores/spaces for fuzzy matching
 *
 * Multiple keys may point to the same array so lookups stay O(1).
 */
function buildMap(
  programs: XMLTVProgram[],
  channels: { id: string; displayName: string }[]
): EPGMap {
  // First pass: group programs by channelId
  const byId: EPGMap = {};
  for (const p of programs) {
    const key = norm(p.channelId);
    if (!byId[key]) byId[key] = [];
    byId[key].push(p);
  }
  for (const key of Object.keys(byId)) {
    byId[key].sort((a, b) => a.startTime - b.startTime);
  }

  // Second pass: add display-name and slug aliases from <channel> elements
  const map: EPGMap = { ...byId };
  for (const ch of channels) {
    const idKey = norm(ch.id);
    const list = byId[idKey];
    if (!list) continue;

    // display name alias
    const nameKey = norm(ch.displayName);
    if (nameKey && !map[nameKey]) map[nameKey] = list;

    // slug: remove dots, underscores, spaces — "CNN.US" → "cnnus"
    const slug = nameKey.replace(/[\s._-]+/g, "");
    if (slug && !map[slug]) map[slug] = list;

    // Also slug the id itself: "CNN.US" → "cnnus"
    const idSlug = idKey.replace(/[\s._-]+/g, "");
    if (idSlug && !map[idSlug]) map[idSlug] = list;
  }

  return map;
}

/** Merge newMap into existing EPGMap without overwriting existing entries. */
function mergeMap(existing: EPGMap, incoming: EPGMap): EPGMap {
  const merged: EPGMap = { ...existing };
  for (const [key, programs] of Object.entries(incoming)) {
    if (!merged[key]) {
      merged[key] = programs;
    } else {
      const seen = new Set(merged[key].map((p) => p.startTime));
      const added = programs.filter((p) => !seen.has(p.startTime));
      if (added.length > 0) {
        merged[key] = [...merged[key], ...added].sort((a, b) => a.startTime - b.startTime);
      }
    }
  }
  return merged;
}

export function EPGProvider({ children }: { children: React.ReactNode }) {
  const [programs, setPrograms] = useState<EPGMap>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Track which URLs have already been fetched this session.
  const loadedUrlsRef = useRef<Set<string>>(new Set());
  // Count of in-flight requests so we clear the loading indicator correctly.
  const inFlightRef = useRef(0);

  // Load cached programs on startup
  useEffect(() => {
    AsyncStorage.getItem(CACHE_KEY).then((raw) => {
      if (!raw) return;
      try {
        const entry: CacheEntry = JSON.parse(raw);
        if (Date.now() - entry.timestamp < CACHE_TTL_MS) {
          setPrograms(entry.programs);
        }
      } catch {}
    });
  }, []);

  const loadFromUrl = useCallback(async (url: string, force = false) => {
    if (!force && loadedUrlsRef.current.has(url)) return;
    // Remove on force so a fresh load replaces previous data for this URL.
    if (force) loadedUrlsRef.current.delete(url);
    loadedUrlsRef.current.add(url);

    inFlightRef.current += 1;
    setLoading(true);
    setError(null);

    try {
      // On web, proxy through server (handles CORS + gzip decompression).
      const isWeb = typeof document !== "undefined";
      const fetchUrl = isWeb
        ? `/api/proxy/playlist?url=${encodeURIComponent(url)}`
        : url;
      const res = await fetch(fetchUrl);
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try { const j = await res.json() as { error?: string }; if (j.error) msg = j.error; } catch {}
        throw new Error(msg);
      }
      const text = await res.text();
      if (!text.trim()) throw new Error("EPG response was empty");

      const data = parseXMLTV(text);
      if (data.programs.length === 0) {
        throw new Error("No programmes found in EPG data — check URL or format");
      }

      const incoming = buildMap(data.programs, data.channels);

      setPrograms((prev) => {
        const merged = mergeMap(prev, incoming);
        const entry: CacheEntry = { timestamp: Date.now(), programs: merged };
        AsyncStorage.setItem(CACHE_KEY, JSON.stringify(entry)).catch(() => {});
        return merged;
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to load EPG";
      setError(msg);
      loadedUrlsRef.current.delete(url); // allow retry
    } finally {
      inFlightRef.current -= 1;
      if (inFlightRef.current === 0) setLoading(false);
    }
  }, []);

  const getPrograms = useCallback((channelId: string): XMLTVProgram[] => {
    const key = norm(channelId);
    const slug = key.replace(/[\s._-]+/g, "");
    return programs[key] ?? programs[slug] ?? [];
  }, [programs]);

  const getProgramAt = useCallback((channelId: string, time: number): XMLTVProgram | null => {
    const list = getPrograms(channelId);
    return list.find((p) => p.startTime <= time && p.endTime > time) ?? null;
  }, [getPrograms]);

  const getCurrentProgram = useCallback((channelId: string): XMLTVProgram | null => {
    return getProgramAt(channelId, Date.now());
  }, [getProgramAt]);

  const getNextProgram = useCallback((channelId: string): XMLTVProgram | null => {
    const now = Date.now();
    const list = getPrograms(channelId);
    return list.find((p) => p.startTime > now) ?? null;
  }, [getPrograms]);

  return (
    <EPGContext.Provider value={{
      programs, loading, error,
      loadFromUrl, getPrograms, getCurrentProgram, getNextProgram, getProgramAt,
    }}>
      {children}
    </EPGContext.Provider>
  );
}

export function useEPG() {
  const ctx = useContext(EPGContext);
  if (!ctx) throw new Error("useEPG must be used within EPGProvider");
  return ctx;
}
