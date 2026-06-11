export interface XMLTVProgram {
  channelId: string;
  title: string;
  description: string;
  startTime: number; // unix ms
  endTime: number; // unix ms
  category?: string;
  icon?: string;
}

export interface XMLTVChannel {
  id: string;
  displayName: string;
  icon?: string;
}

export interface XMLTVData {
  channels: XMLTVChannel[];
  programs: XMLTVProgram[];
}

/** Parse XMLTV datetime string: "20240101120000 +0000" or "20240101120000" */
function parseXMLTVDate(s: string): number {
  const clean = s.trim().replace(/\s.+$/, ""); // remove timezone part
  const year = parseInt(clean.slice(0, 4), 10);
  const month = parseInt(clean.slice(4, 6), 10) - 1;
  const day = parseInt(clean.slice(6, 8), 10);
  const hour = parseInt(clean.slice(8, 10), 10);
  const min = parseInt(clean.slice(10, 12), 10);
  const sec = clean.length >= 14 ? parseInt(clean.slice(12, 14), 10) : 0;

  // Handle timezone offset if present
  const tzMatch = s.match(/([+-])(\d{2})(\d{2})\s*$/);
  let offsetMs = 0;
  if (tzMatch) {
    const sign = tzMatch[1] === "+" ? 1 : -1;
    const tzHours = parseInt(tzMatch[2], 10);
    const tzMins = parseInt(tzMatch[3], 10);
    offsetMs = sign * (tzHours * 60 + tzMins) * 60 * 1000;
  }

  const utc = Date.UTC(year, month, day, hour, min, sec);
  return utc - offsetMs;
}

/** Extract attribute value from an XML tag */
function attr(tag: string, name: string): string {
  const match = tag.match(new RegExp(`${name}="([^"]*)"`));
  return match ? match[1] : "";
}

/** Extract text content between tags (handles simple tags) */
function innerText(xml: string, start: number, end: number): string {
  const slice = xml.slice(start, end);
  // Remove all tags and decode basic entities
  return slice
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export function parseXMLTV(xml: string): XMLTVData {
  const channels: XMLTVChannel[] = [];
  const programs: XMLTVProgram[] = [];

  // Parse channels
  const channelRe = /<channel\b([^>]*)>([\s\S]*?)<\/channel>/g;
  let m: RegExpExecArray | null;

  while ((m = channelRe.exec(xml)) !== null) {
    const id = attr(m[1], "id");
    if (!id) continue;

    const body = m[2];
    const nameMatch = body.match(/<display-name[^>]*>([\s\S]*?)<\/display-name>/);
    const displayName = nameMatch
      ? nameMatch[1].replace(/&amp;/g, "&").replace(/<[^>]+>/g, "").trim()
      : id;

    const iconMatch = body.match(/<icon[^>]*src="([^"]+)"/);
    const icon = iconMatch ? iconMatch[1] : undefined;

    channels.push({ id, displayName, icon });
  }

  // Parse programmes
  const progRe = /<programme\b([^>]*)>([\s\S]*?)<\/programme>/g;

  while ((m = progRe.exec(xml)) !== null) {
    const attrs = m[1];
    const body = m[2];

    const channelId = attr(attrs, "channel");
    const startStr = attr(attrs, "start");
    const stopStr = attr(attrs, "stop");

    if (!channelId || !startStr || !stopStr) continue;

    let startTime: number;
    let endTime: number;
    try {
      startTime = parseXMLTVDate(startStr);
      endTime = parseXMLTVDate(stopStr);
    } catch {
      continue;
    }

    const titleMatch = body.match(/<title[^>]*>([\s\S]*?)<\/title>/);
    const title = titleMatch
      ? titleMatch[1].replace(/&amp;/g, "&").replace(/<[^>]+>/g, "").trim()
      : "Unknown";

    const descMatch = body.match(/<desc[^>]*>([\s\S]*?)<\/desc>/);
    const description = descMatch
      ? descMatch[1].replace(/&amp;/g, "&").replace(/<[^>]+>/g, "").trim()
      : "";

    const catMatch = body.match(/<category[^>]*>([\s\S]*?)<\/category>/);
    const category = catMatch
      ? catMatch[1].replace(/<[^>]+>/g, "").trim()
      : undefined;

    const iconMatch = body.match(/<icon[^>]*src="([^"]+)"/);
    const icon = iconMatch ? iconMatch[1] : undefined;

    programs.push({ channelId, title, description, startTime, endTime, category, icon });
  }

  return { channels, programs };
}
