/**
 * Video embed allowlist. Only YouTube and Vimeo are supported.
 * Any other URL is a configuration error (caught at build/validation time).
 */

export type VideoEmbed =
  | { provider: "youtube"; id: string; embedUrl: string }
  | { provider: "vimeo"; id: string; embedUrl: string };

export class UnsupportedVideoError extends Error {
  constructor(url: string, reason: string) {
    super(`Unsupported video URL "${url}": ${reason}. Supported: YouTube, Vimeo.`);
    this.name = "UnsupportedVideoError";
  }
}

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^\d{5,12}$/;
const VIMEO_HASH = /^[a-f0-9]{6,20}$/;

export const ALLOWED_EMBED_ORIGINS = ["https://www.youtube-nocookie.com", "https://player.vimeo.com"] as const;

export function parseVideoUrl(raw: string): VideoEmbed {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsupportedVideoError(raw, "not a valid URL");
  }
  if (url.protocol !== "https:") throw new UnsupportedVideoError(raw, "must use https");
  const host = url.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  const parts = url.pathname.split("/").filter(Boolean);

  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "youtu.be") {
    let id: string | undefined;
    if (host === "youtu.be") id = parts[0];
    else if (parts[0] === "watch") id = url.searchParams.get("v") ?? undefined;
    else if (parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live") id = parts[1];
    if (!id || !YT_ID.test(id)) throw new UnsupportedVideoError(raw, "could not read a YouTube video id");
    return { provider: "youtube", id, embedUrl: `https://www.youtube-nocookie.com/embed/${id}?rel=0` };
  }

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    let id: string | undefined;
    let hash: string | undefined = url.searchParams.get("h") ?? undefined;
    if (host === "player.vimeo.com" && parts[0] === "video") id = parts[1];
    else if (host === "vimeo.com") {
      id = parts[0];
      if (parts[1] && VIMEO_HASH.test(parts[1])) hash = parts[1];
    }
    if (!id || !VIMEO_ID.test(id)) throw new UnsupportedVideoError(raw, "could not read a Vimeo video id");
    if (hash && !VIMEO_HASH.test(hash)) throw new UnsupportedVideoError(raw, "invalid Vimeo privacy hash");
    const q = new URLSearchParams({ dnt: "1" });
    if (hash) q.set("h", hash);
    return { provider: "vimeo", id, embedUrl: `https://player.vimeo.com/video/${id}?${q.toString()}` };
  }

  throw new UnsupportedVideoError(raw, `host "${url.hostname}" is not allowed`);
}
