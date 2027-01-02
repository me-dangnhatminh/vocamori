import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import YouTubeStudio from '../YouTubeStudio';
import type { YouTubePlayerApi } from '../YouTubePlayer';
import { saveTranscript, transcriptStorageKey } from '../transcript-storage';

const fixture = vi.hoisted(() => ({
  id: 'dQw4w9WgXcQ',
  owner: 'studio-test-owner',
  uiLanguage: 'en' as 'en' | 'vi',
  getAccessToken: vi.fn(async () => 'studio-test-token'),
  updatePreferences: vi.fn(async (_patch: { activeDeck: string }) => {}),
  prepareWordSave: vi.fn(async () => {}),
  player: undefined as YouTubePlayerApi | undefined,
  preferences: {
    sourceLanguage: 'en',
    targetLanguage: 'en',
    subtitleMode: 'original',
    subtitleSecondaryLanguage: 'ja',
    activeDeck: 'My words',
  },
  router: { push: vi.fn(), replace: vi.fn() },
}));

vi.mock('next/navigation', () => ({
  useRouter: () => fixture.router,
  useParams: () => ({ id: fixture.id }),
}));
vi.mock('../LearningCenterContext', () => ({
  useLearningCenter: () => ({
    user: { id: fixture.owner },
    ready: true,
    uiLanguage: fixture.uiLanguage,
    preferences: fixture.preferences,
    getAccessToken: fixture.getAccessToken,
    updatePreferences: fixture.updatePreferences,
  }),
}));
vi.mock('../LearningCenterMenu', () => ({ LearningCenterMenu: () => null }));
vi.mock('../YouTubePlayer', async () => {
  const { useEffect } = await import('react');
  return {
    YouTubePlayer({ onPlayer }: { onPlayer: (player: YouTubePlayerApi) => void }) {
      useEffect(() => {
        if (fixture.player) onPlayer(fixture.player);
      }, [onPlayer]);
      return null;
    },
  };
});
vi.mock('../../vocabulary/UndoDeletionProvider', () => ({
  useUndoDeletion: () => ({ isPending: () => false, prepareWordSave: fixture.prepareWordSave }),
}));

function payload(data: object, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

function mockRequests({
  deleteTranscript = () => Promise.resolve(payload({ ok: true })),
  loadWords = () => payload({ words: [] }),
  loadSentences = () => payload({ sentences: [] }),
  saveWord = async () => payload({ saved: 1 }),
  loadDecks = () => payload({ decks: [{ name: 'My words' }, { name: 'Travel' }] }),
  lookupDictionary = async (_word: string) => payload({ entry: null }),
}: {
  deleteTranscript?: () => Promise<Response>;
  loadWords?: () => Response;
  loadSentences?: () => Response;
  saveWord?: () => Promise<Response>;
  loadDecks?: () => Response;
  lookupDictionary?: (word: string) => Promise<Response>;
} = {}) {
  const fetch = vi.fn(async (input: string, options?: RequestInit) => {
    if (input.startsWith('/api/transcripts')) {
      if (options?.method === 'DELETE') return deleteTranscript();
      return payload({ transcripts: [] });
    }
    if (input.startsWith('/api/words')) return options?.method === 'POST' ? saveWord() : loadWords();
    if (input.startsWith('/api/sentences')) return loadSentences();
    if (input.startsWith('/api/decks')) return loadDecks();
    if (input === '/api/dictionary') return lookupDictionary(JSON.parse(String(options?.body)).word);
    if (input === '/api/translate') return payload({ translation: 'luyện tập' });
    throw new Error(`Unexpected HTTP request ${input}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function storeTrack(cloudSaved?: true) {
  saveTranscript(window.localStorage, fixture.owner, {
    videoId: fixture.id,
    language: 'en',
    sourceKind: 'paste',
    cloudSaved,
    cues: [
      {
        id: '0',
        index: 0,
        startMs: 0,
        endMs: 4000,
        timestampLabel: '00:00',
        sourceText: 'A line to practice.',
        translations: {},
      },
    ],
  });
}

beforeEach(() => {
  localStorage.clear();
  fixture.uiLanguage = 'en';
  fixture.player = undefined;
  fixture.preferences.activeDeck = 'My words';
  fixture.preferences.sourceLanguage = 'en';
  fixture.preferences.targetLanguage = 'en';
  fixture.preferences.subtitleMode = 'original';
  fixture.preferences.subtitleSecondaryLanguage = 'ja';
  fixture.prepareWordSave.mockClear();
  fixture.updatePreferences.mockReset();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  if (!HTMLElement.prototype.scrollTo)
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
      configurable: true,
      value() {},
    });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function positionLookupTokens() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.matches('.lc-lookup-token')) return new DOMRect(120, 120, 60, 24);
    if (this.matches('.transcript-list, .lc-media-area')) return new DOMRect(0, 0, 800, 600);
    return new DOMRect();
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
}

async function openPracticeLookup(user: ReturnType<typeof userEvent.setup>) {
  const transcript = screen.getByRole('tabpanel');
  await user.click(await within(transcript).findByRole('button', { name: 'practice' }));
  return screen.findByRole('dialog', { name: /practice/i });
}

describe('YouTube Studio', () => {
  it('saves a selected bilingual sense with the original cue and deck', async () => {
    vi.stubEnv('NEXT_PUBLIC_VOCAMORI_HYBRID', '1');
    fixture.preferences.targetLanguage = 'vi';
    storeTrack();
    positionLookupTokens();
    const requests = mockRequests({
      lookupDictionary: async (word) =>
        payload({
          word,
          sourceLanguage: 'en',
          targetLanguage: 'vi',
          datasetVersion: 'test',
          partial: false,
          meanings: { n: ['sự luyện tập'], v: ['luyện tập'] },
          senses: [
            { lemma: 'practice', group: 'n', text: 'sự luyện tập', sources: ['sqlite'] },
            { lemma: 'practice', group: 'v', text: 'luyện tập', sources: ['sqlite'] },
          ],
        }),
    });
    const user = userEvent.setup();
    render(<YouTubeStudio />);
    const card = within(await openPracticeLookup(user));
    const sense = await card.findByRole('button', { name: 'luyện tập' });
    await user.click(sense);
    const translation = card.getByRole('tab', { name: 'Translation' });
    expect(card.getByRole('tabpanel')).toHaveTextContent('A line to practice.');
    await user.click(translation);
    await user.keyboard('{ArrowRight}');
    expect(card.getByRole('tab', { name: 'Definitions', selected: true })).toHaveFocus();
    expect(card.getByRole('tabpanel')).toHaveTextContent('No dictionary definitions');
    await user.keyboard('{ArrowRight}');
    expect(translation).toHaveFocus();
    expect(sense).toHaveAttribute('aria-pressed', 'true');
    await user.click(card.getByRole('button', { name: 'Save word' }));
    await card.findByRole('button', { name: 'Saved' });
    const post = requests.mock.calls.find(([url, opts]) => url === '/api/words' && opts?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({
      word: 'practice',
      lemma: 'practice',
      partOfSpeech: 'verb',
      translation: 'luyện tập',
      deck: 'My words',
      context: 'A line to practice.',
      url: expect.stringContaining('&t=0s'),
    });
    expect(requests.mock.calls.filter(([url]) => url === '/api/dictionary')).toHaveLength(1);
  });
  it('keeps a saved translation language while offering only English and Vietnamese as new choices', async () => {
    fixture.preferences.targetLanguage = 'fr';
    mockRequests();
    storeTrack();
    const user = userEvent.setup();
    render(<YouTubeStudio />);

    await user.click(await screen.findByLabelText('Subtitle settings'));
    const translation = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Translation' });
    const selectable = (select: HTMLSelectElement) =>
      Array.from(select.options)
        .filter((option) => !option.hidden && !option.disabled)
        .map((option) => option.value);
    expect(translation).toHaveValue('fr');
    expect(selectable(translation)).toEqual(['vi', 'en']);
    expect(screen.queryByRole('button', { name: 'Multilingual' })).toBeNull();
    await user.selectOptions(translation, 'vi');
    expect(fixture.updatePreferences).toHaveBeenCalledWith({ targetLanguage: 'vi' });

    await user.click(screen.getByRole('tab', { name: 'Sources' }));
    const importLanguage = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Original language', hidden: true });
    expect(selectable(importLanguage)).toEqual(['vi', 'en']);
  });

  it('shows the end of an ended video even when the player returns a stale time, then follows a new seek', async () => {
    mockRequests();
    const duration = 135.321;
    let currentTime = 12.04;
    let playerState = 2;
    const seekTo = vi.fn((seconds: number) => {
      if (seconds === duration) {
        playerState = 0;
        return;
      }
      playerState = 2;
      currentTime = seconds;
    });
    fixture.player = {
      getCurrentTime: () => currentTime,
      getDuration: () => duration,
      getPlayerState: () => playerState,
      getPlaybackRate: () => 1,
      getAvailablePlaybackRates: () => [1],
      setPlaybackRate: vi.fn(),
      seekTo,
      pauseVideo: vi.fn(),
      playVideo: vi.fn(),
      destroy: vi.fn(),
    };
    vi.useFakeTimers();
    await act(async () => {
      render(<YouTubeStudio />);
    });
    const slider = screen.getByRole<HTMLInputElement>('slider', { name: 'Seek video' });
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(slider.valueAsNumber).toBeCloseTo(currentTime, 1);
    expect(screen.getByText('0:12 / 2:15')).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: slider.max } });
    expect(seekTo).toHaveBeenLastCalledWith(duration, true);
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(slider.value).toBe(slider.max);
    expect(slider.max).toBe('135.4');
    expect(screen.getByText('2:15 / 2:15')).toBeInTheDocument();

    fireEvent.change(slider, { target: { value: '0' } });
    expect(seekTo).toHaveBeenLastCalledWith(0, true);
    await act(() => vi.advanceTimersByTimeAsync(500));
    expect(slider.value).toBe('0');
    expect(screen.getByText('0:00 / 2:15')).toBeInTheDocument();
  });

  it('opens the caption editor from the empty player and supports keyboard tab navigation', async () => {
    mockRequests();
    const user = userEvent.setup();
    render(<YouTubeStudio />);
    const subtitles = screen.getByRole('tab', { name: 'Subtitles' });
    subtitles.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Words' })).toHaveFocus();
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Words');
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Add a transcript' })).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Add a transcript' }));
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Sources');
    expect(screen.getByRole('textbox', { name: 'Transcript text' })).toHaveFocus();
  });

  it('preserves a failed removal and reloads after the acknowledged retry', async () => {
    storeTrack();
    const remove = vi.fn().mockResolvedValueOnce(payload({ error: 'Unavailable' }, 503));
    let acknowledge!: (response: Response) => void;
    remove.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          acknowledge = resolve;
        }),
    );
    const fetch = mockRequests({ deleteTranscript: remove });
    const user = userEvent.setup();
    render(<YouTubeStudio />);
    const openDialog = await screen.findByRole('button', { name: 'Remove saved captions' });
    await user.click(openDialog);
    const dialog = screen.getByRole('dialog', { name: 'Remove saved captions for this video?' });
    expect(dialog).toHaveTextContent('All saved caption tracks for this video');
    const confirm = within(dialog).getByRole('button', { name: 'Remove captions' });
    await user.click(confirm);
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Could not confirm removal');
    const storageKey = transcriptStorageKey(fixture.owner);
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toHaveLength(1);
    const transcriptChecks = () =>
      fetch.mock.calls.filter(([url, options]) => url.startsWith('/api/transcripts') && !options?.method).length;
    const initialChecks = transcriptChecks();
    await user.click(confirm);
    expect(confirm).toBeDisabled();
    expect(transcriptChecks()).toBe(initialChecks);
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toHaveLength(1);
    await act(async () => acknowledge(payload({ ok: true })));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(storageKey)!)).toHaveLength(0);
    await waitFor(() => expect(transcriptChecks()).toBeGreaterThan(initialChecks));
    expect(screen.getByText('Saved captions removed from your account and this browser.')).toBeInTheDocument();
  });

  it('clears the cached copy after discovering a deletion on another device', async () => {
    storeTrack(true);
    mockRequests();
    const storageKey = transcriptStorageKey(fixture.owner);
    render(<YouTubeStudio />);
    await waitFor(() => expect(JSON.parse(localStorage.getItem(storageKey)!)).toHaveLength(0));
    expect(screen.queryByRole('button', { name: 'Remove saved captions' })).not.toBeInTheDocument();
  });

  it('retries sentences independently when saved word loading succeeds', async () => {
    const words = vi.fn(() => payload({ words: [] }));
    const sentences = vi
      .fn()
      .mockReturnValueOnce(payload({}, 503))
      .mockImplementation(() => payload({ sentences: [] }));
    mockRequests({ loadWords: words, loadSentences: sentences });
    const user = userEvent.setup();
    render(<YouTubeStudio />);
    await user.click(screen.getByRole('tab', { name: 'Sentences' }));
    const panel = screen.getByRole('tabpanel');
    expect(await within(panel).findByRole('alert')).toHaveTextContent('Saved items could not load.');
    await user.click(within(panel).getByRole('button', { name: 'Try again' }));
    expect(await within(panel).findByText(/No sentences saved from this video/)).toBeInTheDocument();
    expect(words).toHaveBeenCalledOnce();
    expect(sentences).toHaveBeenCalledTimes(2);
  });

  it('syncs the selected Deck separately and retains it for a save retry', async () => {
    storeTrack();
    positionLookupTokens();
    let resolveSave!: (response: Response) => void;
    const saveWord = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSave = resolve;
          }),
      )
      .mockResolvedValueOnce(payload({ saved: 1 }));
    const fetch = mockRequests({ saveWord });
    const user = userEvent.setup();
    const app = render(<YouTubeStudio />);
    const lookup = await openPracticeLookup(user);
    const deck = await within(lookup).findByRole('combobox', { name: 'Save to Deck' });
    await within(lookup).findByRole('option', { name: 'Travel' });
    expect(deck).toHaveClass('lg-select');
    expect(deck).toHaveValue('My words');
    await user.selectOptions(deck, 'Travel');
    expect(fixture.updatePreferences).toHaveBeenCalledWith({ activeDeck: 'Travel' });
    expect(saveWord).not.toHaveBeenCalled();
    fixture.preferences.activeDeck = 'Travel';
    app.rerender(<YouTubeStudio />);
    const save = within(lookup).getByRole('button', { name: 'Save word' });
    expect(save).toHaveClass('lg-btn');
    await user.click(save);
    expect(save).toBeDisabled();
    expect(save).toHaveAttribute('aria-busy', 'true');
    await act(async () => resolveSave(payload({ error: 'Unavailable' }, 503)));
    expect(await within(lookup).findByRole('alert')).toHaveTextContent('Unable to save word.');
    expect(deck).toHaveValue('Travel');
    fixture.uiLanguage = 'vi';
    app.rerender(<YouTubeStudio />);
    expect(within(lookup).getByRole('combobox', { name: 'Lưu vào bộ từ' })).toBe(deck);
    expect(within(lookup).getByRole('button', { name: 'Lưu từ' })).toBe(save);
    expect(within(lookup).getByRole('alert')).toHaveTextContent('Không thể lưu từ.');
    fixture.uiLanguage = 'en';
    app.rerender(<YouTubeStudio />);
    await user.click(save);
    expect(await within(lookup).findByRole('button', { name: 'Saved' })).toBeDisabled();
    const posts = fetch.mock.calls.filter(([url, request]) => url === '/api/words' && request?.method === 'POST');
    expect(posts.map(([, request]) => JSON.parse(String(request?.body)))).toEqual([
      expect.objectContaining({ deck: 'Travel', word: 'practice', context: 'A line to practice.' }),
      expect.objectContaining({ deck: 'Travel', word: 'practice', context: 'A line to practice.' }),
    ]);
  });

  it('keeps the selected word available when deployment protection returns an HTML sign-in page', async () => {
    storeTrack();
    positionLookupTokens();
    mockRequests({ saveWord: async () => new Response('<html>Sign in</html>') });
    const user = userEvent.setup();
    render(<YouTubeStudio />);
    const lookup = within(await openPracticeLookup(user));
    await user.click(await lookup.findByRole('button', { name: 'Save word' }));
    expect(await lookup.findByRole('alert')).toHaveTextContent('Save not confirmed.');
    expect(lookup.getByRole('button', { name: 'Save word' })).toBeEnabled();
  });

  it('releases a stalled save and ignores its late result during a retry', async () => {
    storeTrack();
    positionLookupTokens();
    let finishFirst!: (value: Response) => void;
    let finishRetry!: (value: Response) => void;
    const saveWord = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finishFirst = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            finishRetry = resolve;
          }),
      );
    const fetch = mockRequests({ saveWord });
    const user = userEvent.setup();
    render(<YouTubeStudio />);
    const lookup = within(await openPracticeLookup(user));
    const save = await lookup.findByRole('button', { name: 'Save word' });
    vi.useFakeTimers();
    await act(async () => {
      fireEvent.click(save);
    });
    expect(save).toBeDisabled();
    await act(async () => vi.advanceTimersByTimeAsync(15000));
    expect(lookup.getByRole('alert')).toHaveTextContent('Save not confirmed.');
    expect(save).toBeEnabled();
    const post = fetch.mock.calls.find(([url, request]) => url === '/api/words' && request?.method === 'POST');
    expect(post?.[1]?.signal?.aborted).toBe(true);
    await act(async () => {
      fireEvent.click(save);
    });
    await act(async () => finishFirst(payload({ saved: 1 })));
    expect(save).toHaveAttribute('aria-busy', 'true');
    await act(async () => finishRetry(payload({ saved: 1 })));
    expect(lookup.getByRole('button', { name: 'Saved' })).toBeDisabled();
    expect(saveWord).toHaveBeenCalledTimes(2);
  });

  it('confirms a deleted word only on an explicit retry in the same Studio lookup', async () => {
    storeTrack();
    positionLookupTokens();
    const deletionId = '10000000-0000-4000-8000-000000000001';
    const saveWord = vi
      .fn()
      .mockResolvedValueOnce(payload({ deletionId }, 409))
      .mockResolvedValueOnce(payload({ deletionId }, 409))
      .mockResolvedValueOnce(payload({ saved: 1 }));
    const fetch = mockRequests({ saveWord });
    const user = userEvent.setup();
    const app = render(<YouTubeStudio />);
    const first = within(await openPracticeLookup(user));
    await user.click(await first.findByRole('button', { name: 'Save word' }));
    expect(await first.findByRole('alert')).toHaveTextContent('Save again to start a new review schedule.');
    fixture.uiLanguage = 'vi';
    app.rerender(<YouTubeStudio />);
    expect(first.getByRole('alert')).toHaveTextContent('Từ đã bị xóa. Lưu lại để bắt đầu lịch ôn mới.');
    expect(first.getByRole('button', { name: 'Lưu lại' })).toBeEnabled();
    fixture.uiLanguage = 'en';
    app.rerender(<YouTubeStudio />);
    expect(saveWord).toHaveBeenCalledTimes(1);
    await user.click(first.getByRole('button', { name: 'Close word lookup' }));
    const second = within(await openPracticeLookup(user));
    await user.click(await second.findByRole('button', { name: 'Save word' }));
    await user.click(await second.findByRole('button', { name: 'Save again' }));
    expect(await second.findByRole('button', { name: 'Saved' })).toBeDisabled();
    expect(second.queryByRole('alert')).not.toBeInTheDocument();
    const posts = fetch.mock.calls.filter(([url, request]) => url === '/api/words' && request?.method === 'POST');
    expect(posts.map(([, request]) => JSON.parse(String(request?.body)).deletionId)).toEqual([
      undefined,
      undefined,
      deletionId,
    ]);
  });

  it('keeps the new lookup available while the old save finishes', async () => {
    storeTrack();
    positionLookupTokens();
    let resolveSave!: (response: Response) => void;
    mockRequests({
      saveWord: () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    });
    const user = userEvent.setup();
    render(<YouTubeStudio />);
    const first = await openPracticeLookup(user);
    await user.click(await within(first).findByRole('button', { name: 'Save word' }));
    await user.click(within(first).getByRole('button', { name: 'Close word lookup' }));
    const second = await openPracticeLookup(user);
    await act(async () => resolveSave(payload({ ok: true })));
    expect(await within(second).findByRole('button', { name: 'Save word' })).toBeEnabled();
  });

  it('ignores an old dictionary response after a different lookup opens', async () => {
    storeTrack();
    positionLookupTokens();
    let resolveFirst!: (response: Response) => void;
    mockRequests({
      lookupDictionary: (word) =>
        word === 'practice'
          ? new Promise((resolve) => {
              resolveFirst = resolve;
            })
          : Promise.resolve(payload({ entry: { phonetic: '/current/' } })),
    });
    const user = userEvent.setup();
    render(<YouTubeStudio />);
    const first = await openPracticeLookup(user);
    await user.click(within(first).getByRole('button', { name: 'Close word lookup' }));
    await user.click(within(screen.getByRole('tabpanel')).getByRole('button', { name: 'line' }));
    const current = await screen.findByRole('dialog', { name: /line/i });
    expect(await within(current).findByRole('button', { name: 'Save word' })).toBeEnabled();
    await act(async () => resolveFirst(payload({ entry: { phonetic: '/old/' } })));
    expect(within(current).getByText('/current/')).toBeVisible();
    expect(screen.queryByText('/old/')).not.toBeInTheDocument();
    expect(within(current).getByRole('combobox', { name: 'Save to Deck' })).toHaveValue('My words');
  });
});
