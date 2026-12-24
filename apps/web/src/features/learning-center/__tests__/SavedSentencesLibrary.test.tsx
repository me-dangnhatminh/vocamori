import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SavedSentence } from '@vocamori/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SavedSentencesLibrary } from '../SavedSentencesLibrary';

const state = vi.hoisted(() => ({ uiLanguage: 'en', pronunciationAccent: 'UK', userId: 'owner-a' }));
vi.mock('../LearningCenterContext', () => ({
  useLearningCenter: () => ({
    uiLanguage: state.uiLanguage,
    user: { id: state.userId },
    preferences: { pronunciationAccent: state.pronunciationAccent, voiceEngine: 'microsoft', speechRate: 1.25 },
  }),
}));

const sentence = (id: number, overrides: Partial<SavedSentence> = {}): SavedSentence => ({
  id: String(id),
  sourceText: `Sentence ${id}`,
  translatedText: `Meaning ${id}`,
  sourceLanguage: 'en',
  targetLanguage: 'vi',
  sourceUrl: '',
  timestampMs: null,
  savedAt: Date.UTC(2026, 0, 1),
  ...overrides,
});

describe('Saved sentences', () => {
  beforeEach(() => {
    state.uiLanguage = 'en';
    state.pronunciationAccent = 'UK';
    state.userId = 'owner-a';
  });

  it('explains an empty library', () => {
    render(<SavedSentencesLibrary sentences={[]} busy={false} onDelete={vi.fn()} />);
    expect(screen.getByText(/No sentences yet/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /next page/i })).not.toBeInTheDocument();
  });

  it('marks a learning sentence due when its scheduled interval ends', () => {
    vi.useFakeTimers();
    const dueAt = Date.now() + 10 * 60 * 1000;
    try {
      render(
        <SavedSentencesLibrary
          sentences={[
            sentence(1, {
              srs: {
                stage: 'learning',
                intervalDays: 0,
                easeFactor: 2.3,
                reps: 0,
                lapses: 1,
                lastReviewedAt: Date.now(),
                dueAt,
              },
            }),
          ]}
          busy={false}
          onDelete={vi.fn()}
        />,
      );
      expect(screen.queryByRole('button', { name: /review due sentences/i })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /practice dictation/i })).toBeEnabled();
      act(() => vi.advanceTimersByTime(10 * 60 * 1000));
      expect(screen.getByRole('button', { name: 'Review due sentences (1)' })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows source and translation with their language metadata', () => {
    render(<SavedSentencesLibrary sentences={[sentence(1)]} busy={false} onDelete={vi.fn()} />);
    expect(screen.getByText('Sentence 1')).toHaveAttribute('lang', 'en');
    expect(screen.getByText('Meaning 1')).toHaveAttribute('lang', 'vi');
  });

  it('switches interface language without translating learner content', () => {
    const value = sentence(1, { sourceText: 'Saved sentences', translatedText: 'Câu do người học lưu' });
    const { rerender } = render(<SavedSentencesLibrary sentences={[value]} busy={false} onDelete={vi.fn()} />);
    expect(screen.getByRole('region', { name: 'Saved sentences' })).toBeInTheDocument();
    state.uiLanguage = 'vi';
    rerender(<SavedSentencesLibrary sentences={[value]} busy={false} onDelete={vi.fn()} />);
    expect(screen.getByRole('region', { name: 'Câu đã lưu' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Tìm câu đã lưu' })).toBeInTheDocument();
    expect(screen.getByText('Saved sentences', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText('Câu do người học lưu')).toBeInTheDocument();
  });

  it('searches the original text without regard to case', async () => {
    render(<SavedSentencesLibrary sentences={[sentence(1), sentence(2)]} busy={false} onDelete={vi.fn()} />);
    await userEvent.type(screen.getByRole('textbox', { name: /search saved sentences/i }), 'sEnTeNcE 2');
    expect(screen.getByText('Sentence 2')).toBeInTheDocument();
    expect(screen.queryByText('Sentence 1')).not.toBeInTheDocument();
  });

  it('searches translated text', async () => {
    render(<SavedSentencesLibrary sentences={[sentence(1), sentence(2)]} busy={false} onDelete={vi.fn()} />);
    await userEvent.type(screen.getByRole('textbox', { name: /search saved sentences/i }), 'Meaning 2');
    expect(screen.getByText('Sentence 2')).toBeInTheDocument();
    expect(screen.queryByText('Sentence 1')).not.toBeInTheDocument();
  });

  it('distinguishes no search matches from an empty library', async () => {
    render(<SavedSentencesLibrary sentences={[sentence(1)]} busy={false} onDelete={vi.fn()} />);
    await userEvent.type(screen.getByRole('textbox', { name: /search saved sentences/i }), 'missing');
    expect(screen.getByText('No matching sentences.')).toBeInTheDocument();
  });

  it('pages through eight results and returns to the first page', async () => {
    render(
      <SavedSentencesLibrary
        sentences={Array.from({ length: 9 }, (_, i) => sentence(i + 1))}
        busy={false}
        onDelete={vi.fn()}
      />,
    );
    const previous = screen.getByRole('button', { name: 'Previous page' });
    const next = screen.getByRole('button', { name: 'Next page' });
    expect(previous).toBeDisabled();
    expect(screen.queryByText('Sentence 9')).not.toBeInTheDocument();
    await userEvent.click(next);
    expect(screen.getByText('Sentence 9')).toBeInTheDocument();
    expect(next).toBeDisabled();
    await userEvent.click(previous);
    expect(screen.getByText('Sentence 1')).toBeInTheDocument();
  });

  it('resets pagination when the search changes', async () => {
    render(
      <SavedSentencesLibrary
        sentences={Array.from({ length: 9 }, (_, i) => sentence(i + 1))}
        busy={false}
        onDelete={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await userEvent.type(screen.getByRole('textbox', { name: /search saved sentences/i }), 'Sentence 1');
    expect(screen.getByText('Sentence 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  });

  it('calls deletion with the selected sentence', async () => {
    const value = sentence(1);
    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(<SavedSentencesLibrary sentences={[value]} busy={false} onDelete={onDelete} />);
    await userEvent.click(screen.getByRole('button', { name: /delete.*sentence 1/i }));
    expect(onDelete).toHaveBeenCalledWith(value);
  });

  it('disables deletion while another operation is busy', () => {
    render(<SavedSentencesLibrary sentences={[sentence(1)]} busy onDelete={vi.fn()} />);
    expect(screen.getByRole('button', { name: /delete.*sentence 1/i })).toBeDisabled();
  });

  it('links a YouTube sentence to its timestamp in the learning studio', () => {
    render(
      <SavedSentencesLibrary
        sentences={[sentence(1, { sourceUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', timestampMs: 12345 })]}
        busy={false}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByRole('link', { name: 'Open sentence source' })).toHaveAttribute(
      'href',
      '/learning/youtube/dQw4w9WgXcQ?t=12',
    );
    expect(screen.getByText(/0:12/)).toBeInTheDocument();
  });

  it('opens an external HTTP source safely', () => {
    render(
      <SavedSentencesLibrary
        sentences={[sentence(1, { sourceUrl: 'https://example.org/article' })]}
        busy={false}
        onDelete={vi.fn()}
      />,
    );
    const link = screen.getByRole('link', { name: 'Open sentence source' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('does not create links for unsupported schemes', () => {
    render(
      <SavedSentencesLibrary
        sentences={[sentence(1, { sourceUrl: 'javascript:alert(1)' })]}
        busy={false}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.queryByRole('link', { name: 'Open sentence source' })).not.toBeInTheDocument();
  });

  it('reports when speech playback is unavailable', async () => {
    render(<SavedSentencesLibrary sentences={[sentence(1)]} busy={false} onDelete={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /listen sentence 1/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Speech playback is unavailable.');
  });

  it('plays a sentence at the selected speed, voice and accent and cancels its own clip on replay', () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    class FakeUtterance {
      lang = '';
      constructor(public text: string) {}
    }
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    const british = { name: 'Microsoft UK', lang: 'en-GB' };
    vi.stubGlobal('speechSynthesis', {
      speak,
      cancel,
      getVoices: () => [{ name: 'Google UK', lang: 'en-GB' }, british],
    });
    try {
      render(<SavedSentencesLibrary sentences={[sentence(1)]} busy={false} onDelete={vi.fn()} />);
      const listen = screen.getByRole('button', { name: /listen sentence 1/i });
      fireEvent.click(listen);
      expect(cancel).not.toHaveBeenCalled();
      expect(speak).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'Sentence 1', lang: 'en-GB', rate: 1.25, voice: british }),
      );
      fireEvent.click(listen);
      expect(cancel).toHaveBeenCalledOnce();
      expect(speak).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('updates the page when the underlying sentence list shrinks', () => {
    const values = Array.from({ length: 9 }, (_, i) => sentence(i + 1));
    const { rerender } = render(<SavedSentencesLibrary sentences={values} busy={false} onDelete={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    rerender(<SavedSentencesLibrary sentences={values.slice(0, 3)} busy={false} onDelete={vi.fn()} />);
    expect(within(screen.getByRole('region', { name: 'Saved sentences' })).getByText('Sentence 1')).toBeInTheDocument();
  });

  it('hides the answer while practicing and shows a score after checking', async () => {
    const value = sentence(1, { sourceText: 'We learn together' });
    const speak = vi.fn();
    const cancel = vi.fn();
    class FakeUtterance {
      lang = '';
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    }
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    vi.stubGlobal('speechSynthesis', { speak, cancel });
    try {
      render(<SavedSentencesLibrary sentences={[value]} busy={false} onDelete={vi.fn()} />);
      await userEvent.click(screen.getByRole('button', { name: /practice dictation: we learn together/i }));
      expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: 'We learn together', lang: 'en-GB' }));
      expect(screen.queryByText('We learn together')).not.toBeInTheDocument();
      const input = screen.getByRole('textbox', { name: 'Your answer' });
      await userEvent.type(input, 'We learn together');
      await userEvent.click(screen.getByRole('button', { name: 'Check answer' }));
      expect(screen.getByRole('status')).toHaveTextContent('100%');
      expect(screen.getByText('We learn together', { selector: 'p' })).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Try this sentence again' }));
      expect(screen.queryByText('We learn together')).not.toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: 'Your answer' })).toHaveValue('');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('allows revealing the sentence when speech is unavailable', async () => {
    render(<SavedSentencesLibrary sentences={[sentence(1)]} busy={false} onDelete={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /practice dictation: sentence 1/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Speech playback is unavailable.');
    expect(screen.getByRole('textbox', { name: 'Your answer' })).toHaveFocus();
    expect(screen.queryByText('Sentence 1')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reveal sentence' }));
    expect(screen.getByText('Sentence 1')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('region', { name: 'Saved sentences' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /practice dictation: sentence 1/i })).toHaveFocus();
  });

  it('uses CJK-aware scoring and reports an incorrect dictation', async () => {
    const value = sentence(1, { sourceText: '今日は学校へ行きます', sourceLanguage: 'ja' });
    render(<SavedSentencesLibrary sentences={[value]} busy={false} onDelete={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /practice dictation:/i }));
    const input = screen.getByRole('textbox', { name: 'Your answer' });
    expect(input).toHaveAttribute('lang', 'ja');
    await userEvent.type(input, '今日は学校へ行きます');
    await userEvent.click(screen.getByRole('button', { name: 'Check answer' }));
    expect(screen.getByRole('status')).toHaveTextContent('100%');
    await userEvent.click(screen.getByRole('button', { name: 'Try this sentence again' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Your answer' }), '今日は家へ行きます');
    await userEvent.click(screen.getByRole('button', { name: 'Check answer' }));
    expect(screen.getByRole('status')).not.toHaveTextContent('100%');
  });

  it('ignores a stale speech error from playback canceled by replay', async () => {
    class FakeUtterance {
      lang = '';
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    }
    const spoken: FakeUtterance[] = [];
    vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
    vi.stubGlobal('speechSynthesis', { speak: (utterance: FakeUtterance) => spoken.push(utterance), cancel: vi.fn() });
    try {
      render(<SavedSentencesLibrary sentences={[sentence(1)]} busy={false} onDelete={vi.fn()} />);
      await userEvent.click(screen.getByRole('button', { name: /practice dictation:/i }));
      await userEvent.click(screen.getByRole('button', { name: 'Listen' }));
      expect(spoken).toHaveLength(2);
      spoken[0]?.onerror?.();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('ends practice when the account changes even if the next account has the same sentence ID', async () => {
    const value = sentence(1, { sourceText: 'Private sentence' });
    const { rerender } = render(<SavedSentencesLibrary sentences={[value]} busy={false} onDelete={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: /practice dictation: private sentence/i }));
    state.userId = 'owner-b';
    rerender(
      <SavedSentencesLibrary
        sentences={[sentence(1, { sourceText: 'Other sentence' })]}
        busy={false}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.queryByRole('region', { name: 'Practice dictation' })).not.toBeInTheDocument();
    expect(screen.getByText('Other sentence')).toBeInTheDocument();
  });
});
