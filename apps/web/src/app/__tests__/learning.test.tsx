import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import Home from '../home/page';
import Learning from '../learning/page';

const account = vi.hoisted(() => ({
  user: { id: 'learner' },
  ready: true,
  uiLanguage: 'en',
  getAccessToken: async () => 'test-token',
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => '/home' }));
vi.mock('../../features/learning-center/LearningCenterContext', () => ({ useLearningCenter: () => account }));
vi.mock('@vocamori/ui', () => ({ useTheme: () => ({ theme: 'light' }) }));

function overview(wordCount: number, dueCount: number) {
  return Response.json({
    overview: {
      wordCount,
      dueCount,
      newCount: 0,
      deckCount: 1,
      sentenceCount: 2,
      masteredCount: wordCount / 2,
      reviewsLast7Days: 8,
      activity: [],
    },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  account.uiLanguage = 'en';
});

it.each([
  [0, 0, 'Find a video lesson', '/learning/youtube'],
  [10, 0, 'Choose a lesson', '/learning'],
  [10, 1, 'Review 1 due word', '/learning/vocab?start=due'],
  [10, 3, 'Review 3 due words', '/learning/vocab?start=due'],
] as const)('guides a learner with %i words and %i due to the right activity', async (words, due, label, href) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(overview(words, due)));
  render(<Home />);
  expect(await screen.findByRole('progressbar')).toHaveAttribute('aria-valuenow', words ? '50' : '0');
  expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', href);
  expect(screen.getByRole('link', { name: /Saved sentences/ })).toHaveAttribute(
    'href',
    '/learning/vocab?tab=sentences',
  );
});

it('keeps practice paths available on overview failure and recovers in Vietnamese', async () => {
  account.uiLanguage = 'vi';
  vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(overview(10, 2)));
  render(<Home />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Chưa tải được tiến độ');
  expect(screen.getByRole('link', { name: /Từ vựng và bộ từ/ })).toHaveAttribute('href', '/learning/vocab');
  expect(screen.queryByText('Bắt đầu với video')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByRole('link', { name: 'Ôn 2 từ đến hạn' })).toHaveAttribute(
    'href',
    '/learning/vocab?start=due',
  );
});

it('opens sentence practice directly from Learning', () => {
  render(<Learning />);
  expect(screen.getByRole('link', { name: /Saved sentences/ })).toHaveAttribute(
    'href',
    '/learning/vocab?tab=sentences',
  );
});
