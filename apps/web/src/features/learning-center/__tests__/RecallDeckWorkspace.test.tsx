import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecallDeckWorkspace } from '../RecallDeckWorkspace';

const dependencies = vi.hoisted(() => ({
  getAccessToken: vi.fn(async () => 'token'),
  replace: vi.fn(),
  updatePreferences: vi.fn(async () => {}),
  pendingWordIds: new Set<string>(),
  stage: vi.fn(async (_kind: string, id: string) => {
    dependencies.pendingWordIds.add(id);
  }),
  user: { id: 'user-1', email: 'learner@example.test' },
  uiLanguage: 'en' as 'en' | 'vi',
  preferences: { activeDeck: 'My words', sourceLanguage: 'en', targetLanguage: 'vi', translationEngine: 'google' },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: dependencies.replace }) }));
vi.mock('../LearningCenterContext', () => ({
  useLearningCenter: () => ({
    user: dependencies.user,
    ready: true,
    getAccessToken: dependencies.getAccessToken,
    signOut: vi.fn(),
    signingOut: false,
    preferences: dependencies.preferences,
    updatePreferences: dependencies.updatePreferences,
    uiLanguage: dependencies.uiLanguage,
  }),
}));
vi.mock('../../vocabulary/UndoDeletionProvider', () => ({
  useUndoDeletion: () => ({
    isPending: (kind: string, id: string) => kind === 'words' && dependencies.pendingWordIds.has(id),
    stage: dependencies.stage,
    prepareWordSave: vi.fn(),
  }),
}));

function respond(data: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }),
  );
}

beforeEach(() => {
  dependencies.uiLanguage = 'en';
  dependencies.preferences.sourceLanguage = 'en';
  dependencies.preferences.targetLanguage = 'vi';
  dependencies.pendingWordIds.clear();
  dependencies.stage.mockClear();
  window.history.replaceState(null, '', '/learning/vocab');
  window.localStorage.clear();
  window.sessionStorage.clear();
  dependencies.user.id = 'user-1';
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: async (_name: string, task: () => Promise<void>) => task() },
  });
  window.scrollTo = vi.fn();
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string | URL | Request, options?: RequestInit) => {
      const path = String(input);
      if (path === '/api/words' && options?.method === 'POST') return respond({ saved: 1 });
      if (path.startsWith('/api/decks'))
        return respond({
          decks: [
            { name: 'My words', wordCount: 1 },
            { name: 'Travel', wordCount: 0 },
          ],
        });
      if (path.startsWith('/api/sentences')) return respond({ sentences: [], nextCursor: null });
      if (path.startsWith('/api/words'))
        return respond({
          words: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              word: 'hello',
              translation: 'xin chào',
              context: 'hello world',
              deck: 'My words',
              savedAt: 1,
              targetLanguage: 'vi',
              sourceLanguage: 'en',
            },
          ],
          nextCursor: null,
        });
      if (path.startsWith('/api/preferences')) return respond({ settings: {} });
      if (path.startsWith('/api/reviews'))
        return respond({
          reviews: [
            {
              id: 'review-1',
              wordId: '11111111-1111-4111-8111-111111111111',
              word: 'hello',
              deck: 'My words',
              grade: 'good',
              reviewedAt: '2026-01-01T00:00:00Z',
            },
          ],
        });
      return respond({ error: 'Unexpected request' }, 500);
    }),
  );
});

describe('Recall Deck workspace', () => {
  it('saves the first word directly to the selected empty deck', async () => {
    const user = userEvent.setup();
    render(<RecallDeckWorkspace />);
    await user.click(await screen.findByRole('button', { name: 'Add first word' }));
    const dialog = within(screen.getByRole('dialog'));
    await user.type(dialog.getByRole('textbox', { name: 'Vocab' }), 'journey');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const save = vi
      .mocked(fetch)
      .mock.calls.find(([path, options]) => path === '/api/words' && options?.method === 'POST');
    expect(JSON.parse(String(save?.[1]?.body))).toMatchObject({ word: 'journey', deck: 'Travel' });
  });

  it('keeps a draft open if the word count was not confirmed', async () => {
    const fallback = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((path, options) =>
      path === '/api/words' && options?.method === 'POST' ? respond({ saved: 0 }) : fallback(path, options),
    );
    const user = userEvent.setup();
    render(<RecallDeckWorkspace />);
    await user.click(await screen.findByRole('button', { name: 'Add first word' }));
    const dialog = within(screen.getByRole('dialog'));
    const input = dialog.getByRole('textbox', { name: 'Vocab' });
    await user.type(input, 'journey');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/Save not confirmed/)).toBeVisible();
    expect(input).toHaveValue('journey');
  });

  it('requires an explicit save to restart a deleted word and keeps the draft intact', async () => {
    const fallback = vi.mocked(fetch).getMockImplementation()!;
    const deletionId = '10000000-0000-4000-8000-000000000001';
    const attempts: unknown[] = [];
    vi.mocked(fetch).mockImplementation((path, options) => {
      if (path !== '/api/words' || options?.method !== 'POST') return fallback(path, options);
      attempts.push(JSON.parse(String(options.body)));
      return attempts.length === 1 ? respond({ deletionId }, 409) : respond({ saved: 1 });
    });
    const user = userEvent.setup();
    render(<RecallDeckWorkspace />);
    await user.click(await screen.findByRole('button', { name: 'Add first word' }));
    const dialog = within(screen.getByRole('dialog'));
    await user.type(dialog.getByRole('textbox', { name: 'Vocab' }), 'journey');
    await user.type(dialog.getByRole('textbox', { name: /Meaning/ }), 'chuyến đi');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('Save again to start a new review schedule.');
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).not.toHaveProperty('deletionId');
    await user.click(dialog.getByRole('button', { name: 'Save again' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(attempts[1]).toMatchObject({ word: 'journey', deck: 'Travel', translation: 'chuyến đi', deletionId });
  });

  it('does not carry a deletion confirmation to another lexical identity or reopened dialog', async () => {
    const fallback = vi.mocked(fetch).getMockImplementation()!;
    const attempts: unknown[] = [];
    vi.mocked(fetch).mockImplementation((path, options) => {
      if (path !== '/api/words' || options?.method !== 'POST') return fallback(path, options);
      attempts.push(JSON.parse(String(options.body)));
      return respond({ deletionId: '10000000-0000-4000-8000-000000000001' }, 409);
    });
    const user = userEvent.setup();
    render(<RecallDeckWorkspace />);
    await user.click(await screen.findByRole('button', { name: 'Add first word' }));
    const dialog = within(screen.getByRole('dialog'));
    await user.type(dialog.getByRole('textbox', { name: 'Vocab' }), 'book');
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await dialog.findByRole('alert');
    await user.type(dialog.getByRole('textbox', { name: 'Part of speech' }), 'verb');
    expect(dialog.queryByRole('alert')).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'Save' }));
    await dialog.findByRole('alert');
    await user.click(dialog.getByRole('button', { name: 'Cancel' }));
    await user.click(await screen.findByRole('button', { name: 'Add first word' }));
    const reopened = within(screen.getByRole('dialog'));
    await user.type(reopened.getByRole('textbox', { name: 'Vocab' }), 'book');
    await user.type(reopened.getByRole('textbox', { name: 'Part of speech' }), 'verb');
    await user.click(reopened.getByRole('button', { name: 'Save' }));
    await reopened.findByRole('alert');
    expect(attempts).toHaveLength(3);
    for (const attempt of attempts) expect(attempt).not.toHaveProperty('deletionId');
  });

  it('keeps the revealed card on failure and counts only the confirmed retry', async () => {
    const fallback = vi.mocked(fetch).getMockImplementation()!;
    const attempts: unknown[] = [];
    vi.mocked(fetch).mockImplementation((path, options) => {
      if (path !== '/api/reviews' || options?.method !== 'POST') return fallback(path, options);
      attempts.push(JSON.parse(String(options.body)));
      if (attempts.length === 1) return respond({ error: 'Review unavailable' }, 503);
      return respond({
        review: {
          stage: 'learning',
          reps: 0,
          lapses: 1,
          easeFactor: 2.3,
          intervalDays: 0,
          dueAt: '2026-12-16T15:10:00Z',
          lastReviewedAt: '2026-12-16T15:00:00Z',
        },
      });
    });
    const user = userEvent.setup();
    render(<RecallDeckWorkspace />);
    await user.click(await screen.findByRole('button', { name: 'Quick Learn' }));
    await user.keyboard('[Space]');
    expect(await screen.findByRole('button', { name: '1. Again 10 min' })).toBeEnabled();
    await user.keyboard('1');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not confirm this rating');
    expect(screen.getByText('xin chào')).toBeVisible();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
    await user.keyboard('3');
    expect(attempts).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Session complete' })).toHaveFocus();
    expect(attempts).toHaveLength(2);
    expect(attempts[0]).toMatchObject({ grade: 'again', clientMutationId: expect.any(String) });
    expect(attempts[1]).toEqual(attempts[0]);
    expect(screen.getByText('Again').nextElementSibling).toHaveTextContent('1');
    await user.click(screen.getByText('Words to revisit (1)'));
    expect(screen.getByText('hello')).toBeVisible();
    expect(screen.getByText(/Next review/)).toHaveAttribute('datetime', '2026-12-16T15:10:00Z');
  });

  it('offers Review All Due as soon as an Again interval ends without reloading', async () => {
    vi.useFakeTimers();
    try {
      const now = Date.now();
      const fallback = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation((path, options) => {
        if (!String(path).startsWith('/api/words')) return fallback(path, options);
        return respond({
          words: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              word: 'hello',
              deck: 'My words',
              savedAt: now,
              srs: {
                stage: 'learning',
                intervalDays: 0,
                easeFactor: 2.3,
                reps: 0,
                lapses: 1,
                lastReviewedAt: now,
                dueAt: now + 600000,
              },
            },
          ],
          nextCursor: null,
        });
      });
      await act(async () => {
        render(<RecallDeckWorkspace />);
      });
      expect(screen.getByRole('heading', { name: 'My Decks' })).toBeVisible();
      act(() => vi.advanceTimersByTime(599999));
      expect(screen.queryByRole('button', { name: /Review All Due/ })).not.toBeInTheDocument();
      act(() => vi.advanceTimersByTime(1));
      expect(screen.getByRole('button', { name: /Review All Due/ })).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('recovers an interrupted rating only for its owner and uses the same mutation after reload', async () => {
    const fallback = vi.mocked(fetch).getMockImplementation()!;
    const attempts: unknown[] = [];
    vi.mocked(fetch).mockImplementation((path, options) => {
      if (path !== '/api/reviews' || options?.method !== 'POST') return fallback(path, options);
      attempts.push(JSON.parse(String(options.body)));
      if (attempts.length === 1) return new Promise<Response>(() => {});
      return respond({
        review: {
          stage: 'review',
          reps: 1,
          lapses: 0,
          easeFactor: 2.5,
          intervalDays: 1,
          dueAt: new Date(Date.now() + 86400000).toISOString(),
          lastReviewedAt: new Date().toISOString(),
          replayed: true,
        },
      });
    });
    const learner = userEvent.setup();
    const first = render(<RecallDeckWorkspace />);
    await learner.click(await screen.findByRole('button', { name: 'Quick Learn' }));
    await learner.keyboard('[Space]3');
    await waitFor(() => expect(attempts).toHaveLength(1));
    first.unmount();

    dependencies.user.id = 'user-2';
    const second = render(<RecallDeckWorkspace />);
    expect(await screen.findByRole('button', { name: 'Quick Learn' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    second.unmount();

    dependencies.user.id = 'user-1';
    const restored = render(<RecallDeckWorkspace />);
    expect(await screen.findByRole('alert')).toHaveTextContent('hello Good');
    expect(attempts).toHaveLength(1);
    await learner.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Rating confirmed.')).toBeVisible();
    expect(attempts).toHaveLength(2);
    expect(attempts[0]).toMatchObject({ grade: 'good', clientMutationId: expect.any(String) });
    expect(attempts[1]).toEqual(attempts[0]);
    restored.unmount();

    render(<RecallDeckWorkspace />);
    expect(await screen.findByRole('button', { name: 'Quick Learn' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('accepts only valid interrupted reviews and lets the learner decline retry', async () => {
    const key = 'lingora:review:user-1';
    const attempt = {
      id: '11111111-1111-4111-8111-111111111112',
      grade: 'good',
      wordId: '11111111-1111-4111-8111-111111111111',
    };
    window.sessionStorage.setItem(key, JSON.stringify({ ...attempt, grade: 'invalid' }));
    const initial = render(<RecallDeckWorkspace />);
    expect(await screen.findByRole('button', { name: 'Quick Learn' })).toBeEnabled();
    initial.unmount();
    window.sessionStorage.setItem(key, JSON.stringify(attempt));
    render(<RecallDeckWorkspace />);
    await userEvent.click(await screen.findByRole('button', { name: 'Continue without retrying' }));
    expect(await screen.findByRole('button', { name: 'Quick Learn' })).toBeEnabled();
    expect(window.sessionStorage.getItem(key)).toBeNull();
    expect(vi.mocked(fetch).mock.calls.some(([path]) => path === '/api/reviews')).toBe(false);
  });

  it('allows returning to the library without retrying a deleted word', async () => {
    const fallback = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((path, options) =>
      path === '/api/reviews' && options?.method === 'POST'
        ? respond({ error: 'Word not found' }, 404)
        : fallback(path, options),
    );
    const user = userEvent.setup();
    render(<RecallDeckWorkspace />);
    await user.click(await screen.findByRole('button', { name: 'Quick Learn' }));
    await user.click(screen.getByRole('button', { name: 'Reveal answer' }));
    await user.keyboard('2');
    expect(await screen.findByRole('alert')).toHaveTextContent('Word not found');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to Decks' }));
    expect(screen.getByRole('heading', { name: 'My Decks' })).toHaveFocus();
  });

  it('focuses the cloze input, rejects whitespace and allows a reveal without a guess', async () => {
    const fallback = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((path, options) =>
      path === '/api/preferences'
        ? respond({
            settings: {
              recallSettings: {
                'My words': {
                  mode: 'recall',
                  modes: ['recall'],
                  scope: 'all',
                  order: 'priority',
                  limit: 10,
                  direction: 'envi',
                },
              },
            },
          })
        : fallback(path, options),
    );
    const user = userEvent.setup();
    render(<RecallDeckWorkspace />);
    await user.click(await screen.findByRole('button', { name: 'Quick Learn' }));
    const input = await screen.findByRole('textbox', { name: 'Missing word' });
    expect(input).toHaveFocus();
    expect(screen.queryByText('xin chào')).not.toBeInTheDocument();
    await user.keyboard('   ');
    expect(screen.getByRole('button', { name: 'Check answer' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Show answer' }));
    expect(screen.getByText('Correct answer: hello')).toBeVisible();
    expect(screen.getByText('xin chào')).toBeVisible();
    expect(screen.getByRole('group', { name: 'Rate this review' })).toBeVisible();
  });
  it('loads the library and protects the system Deck', async () => {
    render(<RecallDeckWorkspace />);
    expect(await screen.findByRole('heading', { name: 'My Decks' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Deck: My words' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Rename Deck: My words' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete Deck: Travel' })).toBeEnabled();
  });

  it('preserves a typed example while saving the selected lemma, translation and POS together', async () => {
    vi.stubEnv('NEXT_PUBLIC_VOCAMORI_HYBRID', '1');
    try {
      const fallback = vi.mocked(fetch).getMockImplementation()!;
      vi.mocked(fetch).mockImplementation((url, opts) =>
        url === '/api/dictionary'
          ? respond({
              word: 'running',
              sourceLanguage: 'en',
              targetLanguage: 'vi',
              datasetVersion: 'sample-1',
              partial: false,
              meanings: { n: ['sự chạy'], v: ['chạy'] },
              senses: [
                { lemma: 'running', group: 'n', text: 'sự chạy', sources: ['sqlite'] },
                { lemma: 'run', group: 'v', text: 'chạy', sources: ['sqlite'] },
              ],
            })
          : fallback(url, opts),
      );
      const user = userEvent.setup();
      render(<RecallDeckWorkspace />);
      await user.click(await screen.findByRole('button', { name: 'My words' }));
      await user.click(screen.getByRole('button', { name: 'Add Vocab' }));
      const dialog = within(screen.getByRole('dialog'));
      await user.type(dialog.getByRole('textbox', { name: 'Vocab' }), 'running');
      await user.type(dialog.getByRole('textbox', { name: /Example sentence/ }), 'I am running.');
      await user.click(await dialog.findByRole('button', { name: 'chạy' }));
      await user.click(dialog.getByRole('button', { name: 'Save' }));
      await waitFor(() => {
        const post = vi.mocked(fetch).mock.calls.find(([url, opts]) => url === '/api/words' && opts?.method === 'POST');
        expect(post).toBeDefined();
        expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({
          word: 'running',
          lemma: 'run',
          partOfSpeech: 'verb',
          translation: 'chạy',
          context: 'I am running.',
          deck: 'My words',
        });
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('starts a new vocabulary entry with English and Vietnamese when saved preferences are outside the pair', async () => {
    dependencies.preferences.sourceLanguage = 'ja';
    dependencies.preferences.targetLanguage = 'en';
    render(<RecallDeckWorkspace />);
    await userEvent.click(await screen.findByRole('button', { name: 'My words' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add Vocab' }));
    const dialog = within(screen.getByRole('dialog'));
    const source = dialog.getByRole<HTMLSelectElement>('combobox', { name: 'Source language' });
    const target = dialog.getByRole<HTMLSelectElement>('combobox', { name: 'Translate to' });
    expect(source).toHaveValue('vi');
    expect(target).toHaveValue('en');
    for (const select of [source, target]) {
      expect(
        Array.from(select.options)
          .map((option) => option.value)
          .sort(),
      ).toEqual(['en', 'vi']);
    }
    await userEvent.selectOptions(source, 'en');
    expect(target).toHaveValue('vi');
  });

  it('keeps the saved language pair when editing unrelated vocabulary fields', async () => {
    const fallback = vi.mocked(fetch).getMockImplementation()!;
    const word = {
      id: '11111111-1111-4111-8111-111111111111',
      word: '猫',
      translation: 'chat',
      context: '',
      deck: 'My words',
      savedAt: 1,
      sourceLanguage: 'ja',
      targetLanguage: 'fr',
    };
    vi.mocked(fetch).mockImplementation((input, options) => {
      const path = String(input);
      if (path === `/api/words/${word.id}` && options?.method === 'PATCH') return respond({ ok: true, word });
      if (path.startsWith('/api/words?')) return respond({ words: [word], nextCursor: null });
      return fallback(input, options);
    });

    render(<RecallDeckWorkspace />);
    await userEvent.click(await screen.findByRole('button', { name: 'My words' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Edit 猫' }));
    const dialog = within(screen.getByRole('dialog'));
    const source = dialog.getByRole<HTMLSelectElement>('combobox', { name: 'Source language' });
    const target = dialog.getByRole<HTMLSelectElement>('combobox', { name: 'Translate to' });
    for (const [select, saved] of [
      [source, 'ja'],
      [target, 'fr'],
    ] as const) {
      expect(select).toHaveValue(saved);
      expect(select.selectedOptions[0]).toBeDisabled();
      expect(select.selectedOptions[0]).not.toBeVisible();
    }

    const translation = dialog.getByRole('textbox', { name: /Meaning \/ Translation/ });
    await userEvent.clear(translation);
    await userEvent.type(translation, 'le chat');
    await userEvent.click(dialog.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        `/api/words/${word.id}`,
        expect.objectContaining({ method: 'PATCH', body: expect.any(String) }),
      ),
    );
    const update = vi
      .mocked(fetch)
      .mock.calls.find(([path, options]) => path === `/api/words/${word.id}` && options?.method === 'PATCH');
    expect(JSON.parse(String(update?.[1]?.body))).toMatchObject({
      sourceLanguage: 'ja',
      targetLanguage: 'fr',
      translation: 'le chat',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('filters Decks using the search field', async () => {
    render(<RecallDeckWorkspace />);
    await screen.findByRole('button', { name: 'Travel' });
    const panel = screen.getByRole('region', { name: 'All Decks' });
    expect(within(panel).getByRole('combobox', { name: 'Sort decks' })).toHaveClass('lg-select');
    await userEvent.type(within(panel).getByRole('textbox'), 'Travel');
    expect(within(panel).getByRole('button', { name: 'Travel' })).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'My words' })).not.toBeInTheDocument();
  });

  it('preserves the focused word search and status filter when the language changes', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<RecallDeckWorkspace />);
    await user.click(await screen.findByRole('button', { name: 'My words' }));
    const statusFilter = screen.getByRole('combobox', { name: 'Filter status' });
    const search = screen.getByRole('textbox', { name: 'Search vocabulary' });
    expect(statusFilter).toHaveClass('lg-select');
    expect(search).toHaveClass('lg-input');
    await user.selectOptions(statusFilter, 'new');
    await user.type(search, 'no matching word');
    expect(screen.getByText('No words match this filter.')).toHaveClass('lg-text');
    expect(search).toHaveFocus();

    dependencies.uiLanguage = 'vi';
    rerender(<RecallDeckWorkspace />);
    expect(screen.getByRole('textbox', { name: 'Tìm Vocab' })).toBe(search);
    expect(search).toHaveValue('no matching word');
    expect(search).toHaveFocus();
    expect(screen.getByRole('combobox', { name: 'Lọc trạng thái' })).toHaveValue('new');
    expect(screen.getByRole('combobox', { name: 'Sắp xếp Vocab' })).toHaveValue('saved');
    expect(screen.getByText('Không có từ phù hợp với bộ lọc.')).toBeVisible();
    await user.clear(search);
    expect(screen.getByText('hello')).toBeVisible();
  });

  it('opens a Deck and shows real review history', async () => {
    render(<RecallDeckWorkspace />);
    await userEvent.click(await screen.findByRole('button', { name: 'My words' }));
    await userEvent.click(screen.getByRole('tab', { name: 'Activity' }));
    expect(await screen.findByText(/Good/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/reviews?limit=30&deck=My+words'),
      expect.any(Object),
    );
  });

  function mockLargeDeck(waitForDeckPage?: () => Promise<void>) {
    const fallback = vi.mocked(fetch).getMockImplementation()!;
    const words = ['first word', 'second word', 'matching word'].map((word, index) => ({
      id: `word-${index}`,
      word,
      deck: 'My words',
      translation: `meaning ${index}`,
      context: '',
      savedAt: 100 - index,
    }));
    vi.mocked(fetch).mockImplementation(async (input, options) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/decks') return respond({ decks: [{ name: 'My words', wordCount: 103 }] });
      if (url.pathname === '/api/words') {
        if (url.searchParams.has('deck')) await waitForDeckPage?.();
        return url.searchParams.get('q')
          ? respond({ words: [words[2]], nextCursor: null })
          : respond({ words: words.slice(0, 2), nextCursor: 'more-words' });
      }
      return fallback(input, options);
    });
  }

  it('keeps the Deck total and explains partial progress after a filtered page ends', async () => {
    mockLargeDeck();
    const user = userEvent.setup();
    render(<RecallDeckWorkspace />);
    await user.click(await screen.findByRole('button', { name: 'My words' }));
    expect(screen.getByText('103 Vocab')).toBeVisible();
    expect(within(screen.getByRole('tabpanel')).getByText('103')).toBeVisible();
    expect(screen.getAllByText(/2 of 103 words loaded/).length).toBeGreaterThan(0);

    await user.type(screen.getByRole('textbox', { name: 'Search vocabulary' }), 'matching');
    await screen.findByText('matching word');
    expect(screen.getByText('103 Vocab')).toBeVisible();
    expect(screen.getAllByText(/3 of 103 words loaded/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Load more words' })).not.toBeInTheDocument();
  });

  it('adjusts the paginated Deck total through staging, undo, and commit', async () => {
    const page = Promise.withResolvers<void>();
    const waitForDeckPage = vi.fn(() => page.promise);
    mockLargeDeck(waitForDeckPage);
    const user = userEvent.setup();
    const { rerender } = render(<RecallDeckWorkspace />);
    await user.click(await screen.findByRole('button', { name: 'My words' }));
    await waitFor(() => expect(waitForDeckPage).toHaveBeenCalled());
    const deleteButton = () => screen.getByRole('button', { name: 'Delete first word' });

    await user.click(deleteButton());
    expect(screen.getByText('102 Vocab')).toBeVisible();
    expect(screen.getAllByText(/1 of 102 words loaded/).length).toBeGreaterThan(0);
    dependencies.pendingWordIds.clear();
    rerender(<RecallDeckWorkspace />);
    expect(screen.getByText('103 Vocab')).toBeVisible();

    await user.click(deleteButton());
    await act(async () => {
      dependencies.pendingWordIds.clear();
      const committed = { owner: dependencies.user.id, kind: 'words', id: 'word-0' };
      window.dispatchEvent(new CustomEvent('vocamori-deletion-committed', { detail: committed }));
      window.dispatchEvent(new CustomEvent('vocamori-deletion-committed', { detail: committed }));
    });
    expect(screen.getByText('102 Vocab')).toBeVisible();
    expect(screen.queryByText('first word')).not.toBeInTheDocument();

    // A page requested before the deletion still contains the removed row.
    page.resolve();
    await screen.findByRole('button', { name: 'Load more words' });
    expect(screen.getByText('102 Vocab')).toBeVisible();
    expect(screen.queryByText('first word')).not.toBeInTheDocument();
  });

  it('includes due words from later server pages in the all-due session', async () => {
    const defaultFetch = vi.mocked(fetch).getMockImplementation()!;
    const words = Array.from({ length: 101 }, (_, index) => ({
      id: `due-${index}`,
      word: `word${index}`,
      translation: `meaning${index}`,
      context: `Example ${index}`,
      deck: 'My words',
      savedAt: index,
      targetLanguage: 'vi',
      sourceLanguage: 'en',
      srs: { stage: 'review', intervalDays: 1, easeFactor: 2.5, reps: 1, lapses: 0, dueAt: 1 },
    }));
    vi.mocked(fetch).mockImplementation((input, options) => {
      const path = String(input);
      if (path.startsWith('/api/words')) {
        const cursor = new URL(path, 'http://localhost').searchParams.get('cursor');
        return respond(
          cursor
            ? { words: words.slice(100), nextCursor: null }
            : { words: words.slice(0, 100), nextCursor: 'page-two' },
        );
      }
      return defaultFetch(input, options);
    });

    render(<RecallDeckWorkspace />);
    await userEvent.click(await screen.findByRole('button', { name: /Review All Due/ }));
    await waitFor(() => expect(screen.getByText(/Vocab 1 \//)).toHaveTextContent('Vocab 1 / 101'));
  });

  it('finishes a filtered search at the end of its own cursor', async () => {
    const defaultFetch = vi.mocked(fetch).getMockImplementation()!;
    const word = (id: string, name: string) => ({
      id,
      word: name,
      translation: '',
      context: '',
      deck: 'My words',
      savedAt: 1,
      targetLanguage: 'vi',
      sourceLanguage: 'en',
    });
    const unfiltered = Array.from({ length: 100 }, (_, index) => word(`other-${index}`, `unrelated ${index}`));
    const matches = [
      word('match-1', 'galaxy one'),
      ...Array.from({ length: 99 }, (_, index) => word(`match-${index + 3}`, `galaxy filler ${index}`)),
    ];
    vi.mocked(fetch).mockImplementation((input, options) => {
      const path = String(input);
      if (path.startsWith('/api/words')) {
        const params = new URL(path, 'http://localhost').searchParams;
        if (params.get('q') === 'galaxy' && params.get('status') === 'new') {
          return respond(
            params.get('cursor') === 'filtered-page-2'
              ? { words: [{ ...word('match-2', 'galaxy two'), savedAt: 0 }], nextCursor: null }
              : { words: matches, nextCursor: 'filtered-page-2' },
          );
        }
        return respond({ words: unfiltered, nextCursor: 'unfiltered-page-2' });
      }
      return defaultFetch(input, options);
    });

    const user = userEvent.setup();
    render(<RecallDeckWorkspace />);
    await user.click(await screen.findByRole('button', { name: 'My words' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter status' }), 'new');
    await user.type(screen.getByRole('textbox', { name: 'Search vocabulary' }), 'galaxy');
    expect(await screen.findByText('galaxy one')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load more words' }));
    expect(await screen.findByText(/101 Vocab/)).toBeInTheDocument();
    expect(
      vi.mocked(fetch).mock.calls.some(([input]) => {
        const params = new URL(String(input), 'http://localhost').searchParams;
        return (
          params.get('deck') === 'My words' &&
          params.get('q') === 'galaxy' &&
          params.get('status') === 'new' &&
          params.get('cursor') === 'filtered-page-2'
        );
      }),
    ).toBe(true);
    expect(screen.queryByRole('button', { name: 'Load more words' })).not.toBeInTheDocument();
  });

  it('keeps the next review card when a refreshed first page moves it to a later page', async () => {
    const defaultFetch = vi.mocked(fetch).getMockImplementation()!;
    const word = (id: string, due: boolean, dueAt = 1) => ({
      id,
      word: id,
      translation: `meaning ${id}`,
      context: '',
      deck: 'My words',
      savedAt: 1,
      targetLanguage: 'vi',
      sourceLanguage: 'en',
      srs: { stage: due ? 'review' : 'new', intervalDays: 1, easeFactor: 2.5, reps: 1, lapses: 0, dueAt },
    });
    const first = word('first-due', true, 1);
    const second = word('second-due', true, 2);
    const fillers = Array.from({ length: 98 }, (_, index) => word(`new-${index}`, false));
    let wordRequests = 0;
    vi.mocked(fetch).mockImplementation((input, options) => {
      const path = String(input);
      if (path.startsWith('/api/words')) {
        const params = new URL(path, 'http://localhost').searchParams;
        if (params.get('status') === 'due') return respond({ words: [first, second], nextCursor: null });
        wordRequests += 1;
        return respond(
          wordRequests === 1
            ? { words: [first, second, ...fillers], nextCursor: 'initial-page-2' }
            : { words: [first, word('newly-saved', false), ...fillers], nextCursor: 'refreshed-page-2' },
        );
      }
      if (path.startsWith('/api/reviews') && options?.method === 'POST') {
        return respond({
          review: {
            stage: 'review',
            intervalDays: 1,
            easeFactor: 2.5,
            reps: 2,
            lapses: 0,
            dueAt: '2027-01-01T00:00:00Z',
            lastReviewedAt: '2026-11-24T00:00:00Z',
          },
        });
      }
      return defaultFetch(input, options);
    });

    const user = userEvent.setup();
    render(<RecallDeckWorkspace />);
    await user.click(await screen.findByRole('button', { name: /Review All Due/ }));
    expect(await screen.findByText('first-due')).toBeInTheDocument();
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent('vocamori-deletion-superseded', { detail: { owner: 'user-1', kind: 'words' } }),
      );
    });
    await waitFor(() => expect(wordRequests).toBeGreaterThan(1));
    await user.click(screen.getByRole('button', { name: 'Reveal answer' }));
    await user.click(screen.getByRole('button', { name: /3\. Good/ }));
    expect(await screen.findByText('second-due')).toBeInTheDocument();
    expect(screen.getByText(/Vocab 2 \//)).toHaveTextContent('Vocab 2 / 2');
  });

  it('switches to saved sentences through the library navigation', async () => {
    render(<RecallDeckWorkspace />);
    await userEvent.click(await screen.findByRole('button', { name: /Saved Sentences/ }));
    expect(await screen.findByRole('heading', { name: 'Saved Sentences' })).toBeInTheDocument();
    expect(screen.getByText(/No sentences yet/)).toBeInTheDocument();
  });

  it('keeps decks available when saved sentences are unavailable and retries in place', async () => {
    const defaultFetch = vi.mocked(fetch).getMockImplementation()!;
    let sentencesAvailable = false;
    vi.mocked(fetch).mockImplementation((input, options) => {
      if (String(input).startsWith('/api/sentences') && !sentencesAvailable) {
        return respond({ error: 'Unavailable' }, 503);
      }
      return defaultFetch(input, options);
    });
    const user = userEvent.setup();
    render(<RecallDeckWorkspace />);
    expect(await screen.findByRole('heading', { name: 'My Decks' })).toBeVisible();
    expect(vi.mocked(fetch).mock.calls.some(([input]) => String(input).startsWith('/api/sentences'))).toBe(false);

    await user.click(screen.getByRole('button', { name: /Saved Sentences/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Saved sentences could not load.');
    sentencesAvailable = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Saved Sentences' })).toBeVisible();
    expect(await screen.findByRole('link', { name: 'Choose a video lesson' })).toBeVisible();
  });

  it('starts quick learning for a deck whose words are outside the initial page', async () => {
    const defaultFetch = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation((input, options) => {
      const url = new URL(String(input), 'http://localhost');
      if (url.pathname === '/api/decks') return respond({ decks: [{ name: 'Travel', wordCount: 1 }] });
      if (url.pathname === '/api/words') {
        return url.searchParams.get('deck') === 'Travel'
          ? respond({
              words: [
                {
                  id: 'travel',
                  word: 'ticket',
                  translation: 'vé',
                  context: 'Book a ticket',
                  deck: 'Travel',
                  savedAt: 1,
                  targetLanguage: 'vi',
                  sourceLanguage: 'en',
                },
              ],
              nextCursor: null,
            })
          : respond({ words: [], nextCursor: 'next-page' });
      }
      return defaultFetch(input, options);
    });
    render(<RecallDeckWorkspace />);
    await userEvent.click(await screen.findByRole('button', { name: 'Quick Learn' }));
    expect(await screen.findByText('ticket')).toBeVisible();
    expect(screen.getByText(/Vocab 1 \//)).toHaveTextContent('Vocab 1 / 1');
  });

  it("saves a Deck's study setup through the authenticated preference API", async () => {
    const user = userEvent.setup();
    render(<RecallDeckWorkspace />);
    await user.click(await screen.findByRole('button', { name: 'My words' }));
    await user.click(screen.getByRole('tab', { name: 'Setup' }));
    await user.click(screen.getByRole('radio', { name: /In Order/ }));
    await waitFor(() =>
      expect(
        vi
          .mocked(fetch)
          .mock.calls.some(
            ([path, options]) =>
              path === '/api/preferences' &&
              options?.method === 'PATCH' &&
              JSON.parse(String(options.body)).recallSettings?.['My words']?.order === 'sequential',
          ),
      ).toBe(true),
    );
    expect(localStorage.getItem('lingora-recall-settings-v1')).toBeNull();
  });
});
