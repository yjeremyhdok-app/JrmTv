/**
 * DRM key format utilities.
 *
 * expo-video ClearKey requires kids and keys as lowercase hex (32 chars, no dashes).
 * Users may paste keys in UUID, base64url, base64, or plain hex format.
 *
 * NOTE: We deliberately avoid `atob`/`btoa` — Hermes (React Native) may not support
 * them, or they can behave differently from browser. All conversions use pure JS.
 */

const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * Pure-JS base64 / base64url → hex conversion (no atob dependency).
 * Handles padding or no-padding, standard (+/) and URL-safe (-_) alphabets.
 */
export function base64ToHex(b64: string): string {
  // Normalize URL-safe alphabet
  const std = b64.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  let hex = "";
  let buf = 0;
  let bits = 0;

  for (let i = 0; i < std.length; i++) {
    const val = B64_CHARS.indexOf(std[i]);
    if (val < 0) continue; // skip whitespace / invalid chars
    buf = (buf << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      hex += ((buf >> bits) & 0xff).toString(16).padStart(2, "0");
    }
  }

  return hex;
}

/** Strip UUID dashes and lowercase: "eb676abb-cb34-..." → "eb676abbcb34..." */
export function uuidToHex(uuid: string): string {
  return uuid.replace(/-/g, "").toLowerCase();
}

/**
 * Auto-detect format and return lowercase hex.
 * Supports:
 *   - Hex (32 chars, 0-9a-f)
 *   - UUID  (8-4-4-4-12 with dashes)
 *   - Base64url (no padding, URL-safe alphabet)
 *   - Base64 (with or without == padding)
 */
export function normalizeKey(raw: string): string {
  const s = raw.trim();

  // UUID (8-4-4-4-12)
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) {
    return uuidToHex(s);
  }

  // Pure hex (32 chars = 16 bytes) — pass through unchanged
  if (/^[0-9a-f]{32}$/i.test(s)) {
    return s.toLowerCase();
  }

  // Hex with other even lengths (e.g. 16, 24, 64 chars) — just lowercase
  if (/^[0-9a-f]+$/i.test(s) && s.length % 2 === 0) {
    return s.toLowerCase();
  }

  // Base64 / base64url (contains +/= or -_)
  // or alphanumeric base64url without special chars (length ≈ 22 for 16 bytes)
  const looksLikeB64 =
    /[+/\-_=]/.test(s) ||                    // has base64 special chars
    (s.length === 22 && /^[A-Za-z0-9]+$/.test(s)) ||  // base64url no-padding (16 bytes)
    (s.length === 24 && /^[A-Za-z0-9+/]+=*$/.test(s)); // base64 with padding

  if (looksLikeB64) {
    try {
      const converted = base64ToHex(s);
      if (converted.length >= 16) return converted; // sanity check
    } catch {
      // fall through
    }
  }

  // Fallback: lowercase as-is
  return s.toLowerCase();
}

/** Normalize every kid→key pair in the clearKeys map. */
export function normalizeClearKeys(
  raw: Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [kid, key] of Object.entries(raw)) {
    out[normalizeKey(kid)] = normalizeKey(key);
  }
  return out;
}

/**
 * Parse a ClearKey JSON string and return normalized hex kid→key map.
 * Accepts:
 *   1. Plain map:  { "kid": "key", ... }
 *   2. EME/CPIX license response: { "keys": [{ "kty":"oct","kid":"...","k":"..." }] }
 */
export function parseClearKeyJson(json: string): Record<string, string> | null {
  try {
    const obj = JSON.parse(json);

    // EME/CPIX response format: { keys: [{ kty, kid, k }] }
    if (Array.isArray(obj.keys)) {
      const out: Record<string, string> = {};
      for (const entry of obj.keys as { kid?: string; k?: string }[]) {
        if (entry.kid && entry.k) {
          out[normalizeKey(entry.kid)] = normalizeKey(entry.k);
        }
      }
      return Object.keys(out).length ? out : null;
    }

    // Plain { kid: key } map
    if (typeof obj === "object" && !Array.isArray(obj)) {
      return normalizeClearKeys(obj as Record<string, string>);
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Detect whether a URL points to an HLS AES-128 key (not EME ClearKey).
 * HLS AES-128 is handled automatically by the OS — no DRM config needed.
 */
export function isHlsAes128KeyUrl(url: string): boolean {
  return /\.(key|bin)(\?.*)?$/i.test(url) ||
    url.includes("/hls-key") ||
    url.includes("/aeskey");
}
