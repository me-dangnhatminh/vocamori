'use client';

import { useEffect, useRef } from 'react';
import { t, type UiLanguage } from '@lingora/shared/i18n';

export interface YouTubePlayerApi {
  getIframe?(): HTMLIFrameElement;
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
  Player: new (
    container: HTMLElement,
    options: {
      width: string;
      height: string;
      videoId: string;
      playerVars: { origin: string; playsinline: number; cc_load_policy: number };
      events: {
        onReady: (event: { target: YouTubePlayerApi }) => void;
        onError: (event: { data: number }) => void;
        onPlaybackRateChange: (event: { data: number }) => void;
      };
    },
  ) => YouTubePlayerApi;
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
    const script = document.createElement('script');
    const previousReady = window.onYouTubeIframeAPIReady;
    const cleanUp = () => {
      window.clearTimeout(timer);
      script.onerror = null;
      if (window.onYouTubeIframeAPIReady === onReady) window.onYouTubeIframeAPIReady = previousReady;
    };
    const onFailure = () => {
      cleanUp();
      script.remove();
      apiPromise = null;
      reject(new Error('YouTube player did not load.'));
    };
    const onReady = () => {
      if (!window.YT?.Player) {
        onFailure();
        return;
      }
      cleanUp();
      resolve(window.YT);
      previousReady?.();
    };
    const timer = window.setTimeout(onFailure, 15000);
    window.onYouTubeIframeAPIReady = onReady;
    script.onerror = onFailure;
    script.src = 'https://www.youtube.com/iframe_api';
    document.head.append(script);
  });
  return apiPromise;
}

export function YouTubePlayer({
  videoId,
  onPlayer,
  onError,
  onRateChange,
  uiLanguage,
}: {
  videoId: string;
  uiLanguage: UiLanguage;
  onPlayer: (player: YouTubePlayerApi | null) => void;
  onError: (message: string) => void;
  onRateChange: (rate: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayerApi | null>(null);
  const callbacks = useRef({ onPlayer, onError, onRateChange, uiLanguage });
  callbacks.current = { onPlayer, onError, onRateChange, uiLanguage };

  useEffect(() => {
    const iframe = playerRef.current?.getIframe?.();
    if (iframe) {
      const label = t(uiLanguage, 'youtubePlayerLabel');
      iframe.title = label;
      iframe.setAttribute('aria-label', label);
    }
  }, [uiLanguage]);

  useEffect(() => {
    let active = true;
    let player: YouTubePlayerApi | null = null;
    if (!container.current) return;
    void loadPlayerApi()
      .then((api) => {
        if (!active || !container.current) return;
        player = new api.Player(container.current, {
          width: '100%',
          height: '100%',
          videoId,
          playerVars: { origin: window.location.origin, playsinline: 1, cc_load_policy: 0 },
          events: {
            onReady: (event) => {
              if (!active) return;
              playerRef.current = event.target;
              const iframe = event.target.getIframe?.();
              if (iframe) {
                const label = t(callbacks.current.uiLanguage, 'youtubePlayerLabel');
                iframe.title = label;
                iframe.setAttribute('aria-label', label);
              }
              callbacks.current.onPlayer(event.target);
            },
            onError: (event) => {
              if (active)
                callbacks.current.onError(t(callbacks.current.uiLanguage, 'youtubeCannotPlay', { code: event.data }));
            },
            onPlaybackRateChange: (event) => {
              if (active) callbacks.current.onRateChange(event.data);
            },
          },
        });
      })
      .catch((error) => {
        if (active) callbacks.current.onError(error instanceof Error ? error.message : 'YouTube player unavailable.');
      });
    return () => {
      active = false;
      playerRef.current = null;
      callbacks.current.onPlayer(null);
      player?.destroy();
    };
  }, [videoId]);

  return (
    <div className="yt-iframe-wrapper">
      <div ref={container} aria-label={t(uiLanguage, 'youtubePlayerLabel')} />
    </div>
  );
}
