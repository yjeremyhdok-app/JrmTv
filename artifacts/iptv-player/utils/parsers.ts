export interface ChannelLogoOverlay {
  logoId: string;
  corner: "topLeft" | "topRight" | "bottomLeft" | "bottomRight";
}

export interface Channel {
  id: string;
  name: string;
  url: string;
  logo?: string;
  group: string;
  tvgId?: string;
  headers?: Record<string, string>;
  drmType?: "widevine" | "fairplay" | "playready" | "clearkey";
  drmLicenseServer?: string;
  drmCertificateUrl?: string;
  logoOverlays?: ChannelLogoOverlay[];
}

export interface Playlist {
  id: string;
  name: string;
  url?: string;
  epgUrl?: string;
  format: "m3u" | "xspf" | "json" | "unknown";
  channels: Channel[];
  addedAt: number;
  lastLoaded?: number;
  drmConfig?: {
    type: "widevine" | "fairplay" | "playready" | "clearkey";
    licenseServer?: string;
    headers?: Record<string, string>;
    certificateUrl?: string;
    clearKeys?: Record<string, string>;
  };
}

function generateId(): string {
  return Date.now().toString() + Math.random().toString(36).substring(2, 9);
}

export function detectFormat(content: string): "m3u" | "xspf" | "json" | "unknown" {
  const trimmed = content.trim();
  if (trimmed.startsWith("#EXTM3U") || trimmed.startsWith("#EXTINF")) return "m3u";
  if (trimmed.startsWith("<?xml") || trimmed.includes("<playlist") || trimmed.includes("<trackList")) return "xspf";
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) return "json";
  if (trimmed.includes("#EXTINF")) return "m3u";
  return "unknown";
}

export function parseM3U(content: string): Channel[] {
  const channels: Channel[] = [];
  const lines = content.split("\n").map((l) => l.trim()).filter(Boolean);

  let current: Partial<Channel> | null = null;
  let pendingHeaders: Record<string, string> = {};

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.startsWith("#EXTINF:")) {
      current = { id: generateId(), group: "General" };
      pendingHeaders = {};

      const tvgId = line.match(/tvg-id="([^"]*)"/)?.[1];
      const tvgName = line.match(/tvg-name="([^"]*)"/)?.[1];
      const tvgLogo = line.match(/tvg-logo="([^"]*)"/)?.[1];
      const groupTitle = line.match(/group-title="([^"]*)"/)?.[1];

      const nameMatch = line.match(/,(.+)$/);
      const name = tvgName || nameMatch?.[1]?.trim() || "Unknown Channel";

      current.tvgId = tvgId || undefined;
      current.name = name;
      current.logo = tvgLogo || undefined;
      current.group = groupTitle || "General";
    } else if (line.startsWith("#EXTVLCOPT:") && current) {
      // Parse VLC options for HTTP headers — very common in IPTV playlists
      const opt = line.slice("#EXTVLCOPT:".length);
      const userAgent = opt.match(/^http-user-agent=(.+)/i)?.[1];
      const referrer = opt.match(/^http-referrer=(.+)/i)?.[1];
      const origin = opt.match(/^http-origin=(.+)/i)?.[1];
      if (userAgent) pendingHeaders["User-Agent"] = userAgent.trim();
      if (referrer) pendingHeaders["Referer"] = referrer.trim();
      if (origin) pendingHeaders["Origin"] = origin.trim();
    } else if (line.startsWith("#EXTHTTP:") && current) {
      // Some playlists embed JSON headers: #EXTHTTP:{"User-Agent":"..."}
      try {
        const json = JSON.parse(line.slice("#EXTHTTP:".length));
        Object.assign(pendingHeaders, json);
      } catch {}
    } else if (line.startsWith("#KODIPROP:") && current) {
      // Kodi props for inputstream headers
      const prop = line.slice("#KODIPROP:".length);
      const ua = prop.match(/^inputstream\.adaptive\.stream_headers=.*User-Agent=([^&]+)/i)?.[1];
      if (ua) pendingHeaders["User-Agent"] = decodeURIComponent(ua);
    } else if (line.startsWith("#")) {
      continue;
    } else if (
      current &&
      (line.startsWith("http") ||
        line.startsWith("rtsp") ||
        line.startsWith("rtp") ||
        line.startsWith("udp"))
    ) {
      current.url = line;
      if (Object.keys(pendingHeaders).length > 0) {
        current.headers = { ...pendingHeaders };
      }
      channels.push(current as Channel);
      current = null;
      pendingHeaders = {};
    }
  }

  return channels;
}

export function parseXSPF(content: string): Channel[] {
  const channels: Channel[] = [];
  const trackRegex = /<track>([\s\S]*?)<\/track>/gi;
  const matches = content.matchAll(trackRegex);

  for (const match of matches) {
    const trackContent = match[1];
    const title = trackContent.match(/<title>(.*?)<\/title>/i)?.[1] || "Unknown";
    const location = trackContent.match(/<location>(.*?)<\/location>/i)?.[1];
    const image = trackContent.match(/<image>(.*?)<\/image>/i)?.[1];
    const annotation = trackContent.match(/<annotation>(.*?)<\/annotation>/i)?.[1];

    if (location) {
      channels.push({
        id: generateId(),
        name: title.trim(),
        url: location.trim(),
        logo: image?.trim(),
        group: annotation?.trim() || "General",
      });
    }
  }

  return channels;
}

export function parseJSON(content: string): Channel[] {
  try {
    const data = JSON.parse(content);
    const items = Array.isArray(data) ? data : data.channels || data.streams || data.playlist || [];

    return items
      .filter((item: Record<string, unknown>) => item && (item.url || item.stream_url || item.link))
      .map((item: Record<string, unknown>) => ({
        id: generateId(),
        name: (item.name || item.title || item.channel_name || "Unknown") as string,
        url: (item.url || item.stream_url || item.link) as string,
        logo: (item.logo || item.icon || item.image || item.thumbnail || undefined) as string | undefined,
        group: (item.group || item.category || item.group_title || "General") as string,
        tvgId: (item.tvg_id || item.id || undefined) as string | undefined,
        headers: (item.headers || undefined) as Record<string, string> | undefined,
      }));
  } catch {
    return [];
  }
}

export function parsePlaylist(content: string, name: string, url?: string): Playlist {
  const format = detectFormat(content);
  let channels: Channel[] = [];

  // Extract EPG URL from #EXTM3U header line (url-tvg attribute)
  let epgUrl: string | undefined;
  const firstLine = content.split("\n")[0] ?? "";
  if (firstLine.startsWith("#EXTM3U")) {
    // Both url-tvg and x-tvg-url are used across different IPTV providers.
    const match =
      firstLine.match(/url-tvg="([^"]+)"/i) ??
      firstLine.match(/x-tvg-url="([^"]+)"/i) ??
      firstLine.match(/url-tvg=([^\s"]+)/i) ??
      firstLine.match(/x-tvg-url=([^\s"]+)/i);
    if (match?.[1]?.trim()) epgUrl = match[1].trim();
  }

  switch (format) {
    case "m3u":
      channels = parseM3U(content);
      break;
    case "xspf":
      channels = parseXSPF(content);
      break;
    case "json":
      channels = parseJSON(content);
      break;
    default:
      channels = parseM3U(content);
  }

  return {
    id: generateId(),
    name,
    url,
    epgUrl,
    format,
    channels,
    addedAt: Date.now(),
    lastLoaded: Date.now(),
  };
}

export function getGroups(channels: Channel[]): string[] {
  const groups = new Set(channels.map((c) => c.group));
  return Array.from(groups).sort();
}

export function filterChannels(channels: Channel[], query: string, group?: string): Channel[] {
  let filtered = channels;
  if (group && group !== "All") {
    filtered = filtered.filter((c) => c.group === group);
  }
  if (query.trim()) {
    const q = query.toLowerCase();
    filtered = filtered.filter(
      (c) => c.name.toLowerCase().includes(q) || c.group.toLowerCase().includes(q)
    );
  }
  return filtered;
}

/** Detect stream type from URL */
export function detectStreamType(url: string): string {
  if (url.includes(".m3u8") || url.includes("hls") || url.includes("chunklist")) return "HLS";
  if (url.includes(".mpd") || url.includes("dash")) return "DASH";
  if (url.startsWith("rtsp://")) return "RTSP";
  if (url.startsWith("rtp://") || url.startsWith("udp://")) return "RTP/UDP";
  return "HTTP";
}
