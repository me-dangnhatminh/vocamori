import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { YouTubePlayer, type YouTubePlayerApi } from '../YouTubePlayer';

type Events = {
  onReady: (event: { target: YouTubePlayerApi }) => void;
  onError: (event: { data: number }) => void;
  onPlaybackRateChange: (event: { data: number }) => void;
};
let events: Events;
let iframe: HTMLIFrameElement;
let player: YouTubePlayerApi;
let calls: { videoId: string; origin: string }[];

beforeEach(() => {
  calls = [];
  iframe = document.createElement('iframe');
  window.YT = {
    Player: class implements YouTubePlayerApi {
      getIframe = () => iframe;
      getCurrentTime = () => 0;
      getDuration = () => 0;
      getPlayerState = () => 0;
      getPlaybackRate = () => 1;
      getAvailablePlaybackRates = () => [1];
      setPlaybackRate = vi.fn();
      seekTo = vi.fn();
      pauseVideo = vi.fn();
      playVideo = vi.fn();
      destroy = vi.fn();
      constructor(
        container: HTMLElement,
        options: { videoId: string; playerVars: { origin: string }; events: Events },
      ) {
        container.append(iframe);
        calls.push({ videoId: options.videoId, origin: options.playerVars.origin });
        events = options.events;
        player = this;
      }
    },
  };
});
afterEach(() => {
  delete window.YT;
});

describe('YouTube player', () => {
  const callbacks = () => ({ onPlayer: vi.fn(), onError: vi.fn(), onRateChange: vi.fn() });

  it('initializes the requested video and announces the ready player', async () => {
    const props = callbacks();
    render(<YouTubePlayer videoId="dQw4w9WgXcQ" uiLanguage="en" {...props} />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({ videoId: 'dQw4w9WgXcQ', origin: window.location.origin });
    act(() => events.onReady({ target: player }));
    expect(props.onPlayer).toHaveBeenCalledWith(player);
    expect(iframe).toHaveAttribute('title', 'YouTube video player');
  });

  it('reports player errors and playback-rate changes', async () => {
    const props = callbacks();
    render(<YouTubePlayer videoId="dQw4w9WgXcQ" uiLanguage="en" {...props} />);
    await waitFor(() => expect(calls).toHaveLength(1));
    act(() => {
      events.onError({ data: 101 });
      events.onPlaybackRateChange({ data: 1.5 });
    });
    expect(props.onError).toHaveBeenCalledWith(expect.stringContaining('101'));
    expect(props.onRateChange).toHaveBeenCalledWith(1.5);
  });

  it('updates accessible player labels when the interface language changes', async () => {
    const props = callbacks();
    const view = render(<YouTubePlayer videoId="dQw4w9WgXcQ" uiLanguage="en" {...props} />);
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(view.container.querySelector('div[aria-label]')).toBeNull();
    act(() => events.onReady({ target: player }));
    view.rerender(<YouTubePlayer videoId="dQw4w9WgXcQ" uiLanguage="vi" {...props} />);
    expect(iframe.title).not.toBe('YouTube video player');
    expect(screen.getByLabelText(iframe.title)).toBe(iframe);
    expect(calls).toHaveLength(1);
  });

  it('destroys the old instance on video change and ignores late callbacks', async () => {
    const props = callbacks();
    const view = render(<YouTubePlayer videoId="dQw4w9WgXcQ" uiLanguage="en" {...props} />);
    await waitFor(() => expect(calls).toHaveLength(1));
    const oldEvents = events;
    const oldPlayer = player;
    view.rerender(<YouTubePlayer videoId="abcdefghijk" uiLanguage="en" {...props} />);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(oldPlayer.destroy).toHaveBeenCalledOnce();
    act(() => oldEvents.onError({ data: 2 }));
    expect(props.onError).not.toHaveBeenCalled();
  });

  it('destroys the player and clears it on unmount', async () => {
    const props = callbacks();
    const view = render(<YouTubePlayer videoId="dQw4w9WgXcQ" uiLanguage="en" {...props} />);
    await waitFor(() => expect(calls).toHaveLength(1));
    view.unmount();
    expect(player.destroy).toHaveBeenCalledOnce();
    expect(props.onPlayer).toHaveBeenLastCalledWith(null);
  });
});
