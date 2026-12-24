import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { usePreferences } from '../use-preferences';

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

it('reads valid legacy fields and ignores delayed preferences after a newer edit', async () => {
  window.localStorage.setItem(
    'lingora-preferences:reader',
    JSON.stringify({
      activeDesk: 'Travel',
      translationEngine: ' GOOGLE ',
      subtitleSpeed: 99,
    }),
  );
  let finishRead!: (response: Response) => void;
  const fetchPreferences = vi.fn((_url: string, init?: RequestInit) =>
    init?.method === 'PATCH'
      ? Promise.resolve(Response.json({ settings: { activeDeck: 'Study' } }))
      : new Promise<Response>((resolve) => {
          finishRead = resolve;
        }),
  );
  vi.stubGlobal('fetch', fetchPreferences);
  const onCloudChange = vi.fn();
  const { result, unmount } = renderHook(() =>
    usePreferences({
      ownerId: 'reader',
      getCurrentOwner: () => 'reader',
      getAccessToken: async () => 'token',
      onCloudChange,
    }),
  );

  expect(result.current.preferences.activeDeck).toBe('Travel');
  expect(result.current.preferences.translationEngine).toBe('google');
  expect(result.current.preferences.subtitleSpeed).toBe(1);
  await waitFor(() => expect(finishRead).toBeTypeOf('function'));
  await act(() => result.current.updatePreferences({ activeDeck: 'Study' }));
  await act(async () => finishRead(Response.json({ settings: { activeDeck: 'Old', uiLanguage: 'vi' } })));

  expect(result.current.preferences.activeDeck).toBe('Study');
  expect(onCloudChange).toHaveBeenCalledWith('reader');
  expect(JSON.parse(window.localStorage.getItem('lingora-preferences:reader')!)).toEqual({ activeDeck: 'Study' });
  const readSignal = fetchPreferences.mock.calls[0][1]?.signal;
  unmount();
  expect(readSignal?.aborted).toBe(true);
});

it('retains a failed optimistic interface language selection through background refresh and retry', async () => {
  const fetchPreferences = vi.fn((_url: string, init?: RequestInit) =>
    Promise.resolve(
      init?.method === 'PATCH'
        ? Response.json({ error: 'Offline' }, { status: 503 })
        : Response.json({ settings: { uiLanguage: 'en' } }),
    ),
  );
  vi.stubGlobal('fetch', fetchPreferences);
  const { result } = renderHook(() =>
    usePreferences({
      ownerId: 'reader',
      getCurrentOwner: () => 'reader',
      getAccessToken: async () => 'token',
      onCloudChange: vi.fn(),
    }),
  );
  await waitFor(() => expect(fetchPreferences).toHaveBeenCalledTimes(1));
  await act(async () => {
    await expect(result.current.setUiLanguage('vi')).rejects.toThrow('Offline');
  });
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
  await waitFor(() => expect(fetchPreferences).toHaveBeenCalledTimes(3));
  expect(result.current.uiLanguage).toBe('vi');

  fetchPreferences.mockResolvedValueOnce(Response.json({ settings: { uiLanguage: 'vi' } }));
  await act(() => result.current.setUiLanguage('vi'));
  expect(result.current.uiLanguage).toBe('vi');
  expect(document.documentElement.lang).toBe('vi');
});

it('refreshes voice settings on focus and ignores a slower initial read', async () => {
  const initial = Promise.withResolvers<Response>();
  const settings = { sourceLanguage: 'vi', voiceEngine: 'system', pronunciationAccent: 'UK', speechRate: 1.25 };
  const fetchPreferences = vi
    .fn()
    .mockReturnValueOnce(initial.promise)
    .mockResolvedValueOnce(Response.json({ settings }));
  vi.stubGlobal('fetch', fetchPreferences);
  const { result } = renderHook(() =>
    usePreferences({
      ownerId: 'reader',
      getCurrentOwner: () => 'reader',
      getAccessToken: async () => 'token',
      onCloudChange: vi.fn(),
    }),
  );
  await waitFor(() => expect(fetchPreferences).toHaveBeenCalledTimes(1));
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
  await waitFor(() => expect(result.current.preferences).toMatchObject(settings));
  await act(async () => initial.resolve(Response.json({ settings: { speechRate: 0.75 } })));
  expect(result.current.preferences).toMatchObject(settings);
  fetchPreferences.mockResolvedValueOnce(
    Response.json({ settings: { ...settings, speechRate: 0.75, voiceEngine: 'google' } }),
  );
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
  });
  await waitFor(() =>
    expect(result.current.preferences).toMatchObject({ ...settings, speechRate: 0.75, voiceEngine: 'google' }),
  );
});
