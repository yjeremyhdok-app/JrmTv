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

const CACHE_KEY = "@iptv:epg_cache_v1";
const CACHE_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

interface CacheEntry {
  url: string;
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
  // Sort by start time
  for (const key of Object.keys(map)) {
    map[key].sort((a, b) => a.startTime - b.startTime);
  }
  return map;
}

export function EPGProvider({ children }: { children: React.ReactNode }) {
  const [programs, setPrograms] = useState<EPGMap>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadingRef = useRef(false);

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
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);

    try {
      // On web, proxy through server to avoid CORS issues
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
      const map = buildMap(data.programs);
      setPrograms(map);

      const entry: CacheEntry = { url, timestamp: Date.now(), programs: map };
      AsyncStorage.setItem(CACHE_KEY, JSON.stringify(entry)).catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load EPG");
    } finally {
      setLoading(false);
      loadingRef.current = false;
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
