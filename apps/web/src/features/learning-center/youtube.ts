/** Accept only a YouTube video URL or an 11-character video ID. */
export function youtubeWatchUrl(input: string): string | null {
  const trimmed = input.trim();
  const videoId = /^[A-Za-z0-9_-]{11}$/.test(trimmed) ? trimmed : (() => {
    try {
      const url = new URL(trimmed);
      if (url.protocol !== "https:" && url.protocol !== "http:") return null;
      const host = url.hostname.toLowerCase();
      if (host === "youtu.be") return url.pathname.slice(1).split("/")[0];
      if (!["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host)) return null;
      if (url.pathname === "/watch") return url.searchParams.get("v");
      const match = /^\/(?:shorts|live)\/([^/]+)\/?$/.exec(url.pathname);
      return match?.[1] ?? null;
    } catch {
      return null;
    }
  })();
  return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId)
    ? `https://www.youtube.com/watch?v=${videoId}` : null;
}
