import { Platform } from "react-native";

const DEFAULT_UA =
  "Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/90.0.4430.91 Mobile Safari/537.36";

export async function resolveStreamUrl(
  rawUrl: string,
  headers: Record<string, string> = {}
): Promise<{ url: string; headers: Record<string, string> }> {
  if (Platform.OS === "web") {
    // On web the <video> element can't send custom headers, and IPTV servers
    // almost never set CORS headers — so proxy everything through the API server.
    // The proxy also rewrites HLS manifest URLs so segments are also proxied.
    const params = new URLSearchParams({ url: rawUrl });
    const channelHeaders = { ...headers };
    // Remove User-Agent — the proxy adds its own; browsers block setting it anyway
    delete channelHeaders["User-Agent"];
    delete channelHeaders["user-agent"];
    if (Object.keys(channelHeaders).length > 0) {
      params.set("h", JSON.stringify(channelHeaders));
    }
    return { url: `/api/proxy/stream?${params.toString()}`, headers: {} };
  }

  // Native: HEAD request to follow redirects (headers are applied natively by expo-video)
  const merged: Record<string, string> = { "User-Agent": DEFAULT_UA, ...headers };
  try {
    const res = await fetch(rawUrl, { method: "HEAD", headers: merged, redirect: "follow" });
    const finalUrl = res.url && res.url !== rawUrl ? res.url : rawUrl;
    return { url: finalUrl, headers: merged };
  } catch {
    return { url: rawUrl, headers: merged };
  }
}

export function inferResolution(channelName: string, url: string): string {
  const t = `${channelName} ${url}`.toLowerCase();
  if (/4k|uhd|2160/.test(t)) return "4K";
  if (/fhd|1080/.test(t)) return "1080p";
  if (/\bhd\b|720/.test(t)) return "720p";
  if (/\bsd\b|480|360|576/.test(t)) return "SD";
  return "HD";
}
