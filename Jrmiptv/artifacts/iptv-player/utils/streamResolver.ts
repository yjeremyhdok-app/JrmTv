const DEFAULT_UA =
  "Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/90.0.4430.91 Mobile Safari/537.36";

export async function resolveStreamUrl(
  rawUrl: string,
  headers: Record<string, string> = {}
): Promise<{ url: string; headers: Record<string, string> }> {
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
