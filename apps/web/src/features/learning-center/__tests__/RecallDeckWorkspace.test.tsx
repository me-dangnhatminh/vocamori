import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecallDeckWorkspace } from '../RecallDeckWorkspace';

const dependencies = vi.hoisted(() => ({
  getAccessToken: vi.fn(async () => 'token'),
  replace: vi.fn(),
  updatePreferences: vi.fn(async () => {}),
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
  useUndoDeletion: () => ({ isPending: () => false, stage: vi.fn(), prepareWordSave: vi.fn() }),
}));

function respond(data: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }),
  );
}

beforeEach(() => {
  dependencies.uiLanguage = 'en';
  window.history.replaceState(null, '', '/learning/vocab');
  window.localStorage.clear();
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: async (_name: string, task: () => Promise<void>) => task() },
  });
  window.scrollTo = vi.fn();
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string | URL | Request) => {
      const path = String(input);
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
  it('loads the library and protects the system Deck', async () => {
    render(<RecallDeckWorkspace />);
    expect(await screen.findByRole('heading', { name: 'My Decks' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Deck: My words' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Rename Deck: My words' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete Deck: Travel' })).toBeEnabled();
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
        new CustomEvent('lingora-deletion-superseded', { detail: { owner: 'user-1', kind: 'words' } }),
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
