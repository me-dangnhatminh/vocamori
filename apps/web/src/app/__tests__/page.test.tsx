import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import LandingPage from '../page';

const state = vi.hoisted(() => ({ uiLanguage: 'en' as 'en' | 'vi' }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('../../features/learning-center/LearningCenterContext', () => ({
  useLearningCenter: () => ({ ready: true, uiLanguage: state.uiLanguage }),
}));
vi.mock('../../features/learning-center/LanguagePicker', () => ({ LanguagePicker: () => null }));
vi.mock('@vocamori/ui', () => ({ useTheme: () => ({ theme: 'light' }) }));

beforeEach(() => {
  window.localStorage.clear();
});

it('offers English and Vietnamese in the public translation preview', async () => {
  state.uiLanguage = 'en';
  const { container } = render(<LandingPage />);
  const picker = screen.getByRole('combobox', { name: 'Translate into' });
  expect(Array.from((picker as HTMLSelectElement).options, ({ value }) => value)).toEqual(['vi', 'en']);
  expect(container.querySelector('.landing-caption-translation')).toHaveAttribute('lang', 'vi');
  await userEvent.selectOptions(picker, 'en');
  expect(container.querySelector('.landing-caption-translation')).toHaveAttribute('lang', 'en');
});

it.each([
  ['en', 'Save sample', 'Saved in preview'],
  ['vi', 'Lưu từ mẫu', 'Đã lưu trong bản thử'],
] as const)(
  'includes the visible shelf action and sample word in the %s accessible name',
  async (language, save, saved) => {
    state.uiLanguage = language;
    render(<LandingPage />);
    const saveButton = screen.getByRole('button', { name: `${save} subtle` });
    expect(saveButton).toHaveAttribute('aria-pressed', 'false');
    expect(saveButton).toHaveTextContent(save);

    saveButton.focus();
    await userEvent.keyboard('[Space]');
    const savedButton = screen.getByRole('button', { name: `${saved} subtle` });
    expect(savedButton).toHaveAttribute('aria-pressed', 'true');
    expect(savedButton).toHaveTextContent(saved);

    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: `${save} subtle` })).toHaveAttribute('aria-pressed', 'false');
  },
);
