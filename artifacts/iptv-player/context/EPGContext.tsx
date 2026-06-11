import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { parseXMLTV, XMLTVProgram } from "@/utils/xmltvParser";

export type { XMLTVProgram as EPGProgram };

/** Programs keyed by channel tvg-id (lowercase) */
type EPGMap = Record<string, XMLTVProgram[]>;

interface EPGContextType {
  programs: EPGMap;
  loading: boolean;
  error: string | null;
  loadFromUrl: (url: string) => Promise<void>;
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

function normalizeId(id: string): string {
  return id.toLowerCase().trim();
}

function buildMap(programs: XMLTVProgram[]): EPGMap {
  const map: EPGMap = {};
  for (const p of programs) {
    const key = normalizeId(p.channelId);
    if (!map[key]) map[key] = [];
    map[key].push(p);
  }
  for (const key of Object.keys(map)) {
    map[key].sort((a, b) => a.startTime - b.startTime);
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
      // Combine and deduplicate by startTime, then re-sort.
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

  // Track which URLs have already been fetched this session so we never
  // double-fetch the same source, and don't block other URLs from loading.
  const loadedUrlsRef = useRef<Set<string>>(new Set());
  // Count of in-flight requests so we can clear the loading indicator
  // when all concurrent fetches finish.
  const inFlightRef = useRef(0);

  // Load cached data on startup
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

  const loadFromUrl = useCallback(async (url: string) => {
    // Skip if already loaded or currently loading this exact URL.
    if (loadedUrlsRef.current.has(url)) return;
    loadedUrlsRef.current.add(url);

    inFlightRef.current += 1;
    setLoading(true);
    setError(null);

    try {
      // On web, proxy through server to avoid CORS issues.
      // The playlist proxy also decompresses gzip EPG files automatically.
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
      const data = parseXMLTV(text);
      const incoming = buildMap(data.programs);

      setPrograms((prev) => {
        const merged = mergeMap(prev, incoming);
        // Persist the merged map so the next cold start uses the latest data.
        const entry: CacheEntry = { timestamp: Date.now(), programs: merged };
        AsyncStorage.setItem(CACHE_KEY, JSON.stringify(entry)).catch(() => {});
        return merged;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load EPG");
      // Allow a retry next time the effect runs by clearing the URL.
      loadedUrlsRef.current.delete(url);
    } finally {
      inFlightRef.current -= 1;
      if (inFlightRef.current === 0) setLoading(false);
    }
  }, []);

  const getPrograms = useCallback((channelId: string): XMLTVProgram[] => {
    const key = normalizeId(channelId);
    return programs[key] ?? [];
  }, [programs]);

  const getProgramAt = useCallback((channelId: string, time: number): XMLTVProgram | null => {
    const list = programs[normalizeId(channelId)] ?? [];
    return list.find((p) => p.startTime <= time && p.endTime > time) ?? null;
  }, [programs]);

  const getCurrentProgram = useCallback((channelId: string): XMLTVProgram | null => {
    return getProgramAt(channelId, Date.now());
  }, [getProgramAt]);

  const getNextProgram = useCallback((channelId: string): XMLTVProgram | null => {
    const now = Date.now();
    const list = programs[normalizeId(channelId)] ?? [];
    return list.find((p) => p.startTime > now) ?? null;
  }, [programs]);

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
