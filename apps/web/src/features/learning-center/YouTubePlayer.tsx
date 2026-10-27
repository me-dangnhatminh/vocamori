"use client";

import { useEffect, useRef } from "react";

export interface YouTubePlayerApi {
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getPlaybackRate(): number;
  getAvailablePlaybackRates(): number[];
  setPlaybackRate(rate: number): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  pauseVideo(): void;
  playVideo(): void;
  destroy(): void;
}

interface YouTubeApi {
  Player: new (container: HTMLElement, options: {
    width: string; height: string; videoId: string;
    playerVars: { origin: string; playsinline: number; cc_load_policy: number };
    events: {
      onReady: (event: { target: YouTubePlayerApi }) => void;
      onError: (event: { data: number }) => void;
      onPlaybackRateChange: (event: { data: number }) => void;
    };
  }) => YouTubePlayerApi;
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YouTubeApi> | null = null;
function loadPlayerApi(): Promise<YouTubeApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const previousReady = window.onYouTubeIframeAPIReady;
    const timer = window.setTimeout(() => { apiPromise = null; reject(new Error("YouTube player did not load.")); }, 15000);
    window.onYouTubeIframeAPIReady = () => {
      previousReady?.();
      window.clearTimeout(timer);
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error("YouTube player unavailable."));
    };
    script.onerror = () => { window.clearTimeout(timer); apiPromise = null; reject(new Error("YouTube player did not load.")); };
    script.src = "https://www.youtube.com/iframe_api";
    document.head.append(script);
  });
  return apiPromise;
}

export function YouTubePlayer({ videoId, onPlayer, onError, onRateChange }: {
  videoId: string;
  onPlayer: (player: YouTubePlayerApi | null) => void;
  onError: (message: string) => void;
  onRateChange: (rate: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onPlayer, onError, onRateChange });
  callbacks.current = { onPlayer, onError, onRateChange };

  useEffect(() => {
    let active = true;
    let player: YouTubePlayerApi | null = null;
    if (!container.current) return;
    void loadPlayerApi().then(api => {
      if (!active || !container.current) return;
      player = new api.Player(container.current, {
        width: "100%", height: "100%", videoId,
        playerVars: { origin: window.location.origin, playsinline: 1, cc_load_policy: 0 },
        events: {
          onReady: event => { if (active) callbacks.current.onPlayer(event.target); },
          onError: event => { if (active) callbacks.current.onError(`YouTube cannot play this video (code ${event.data}).`); },
          onPlaybackRateChange: event => { if (active) callbacks.current.onRateChange(event.data); },
        },
      });
    }).catch(error => { if (active) callbacks.current.onError(error instanceof Error ? error.message : "YouTube player unavailable."); });
    return () => { active = false; callbacks.current.onPlayer(null); player?.destroy(); };
  }, [videoId]);

  return <div className="yt-iframe-wrapper"><div ref={container} aria-label="YouTube video player" /></div>;
}
