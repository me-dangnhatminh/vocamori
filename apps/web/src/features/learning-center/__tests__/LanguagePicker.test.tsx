import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { LanguagePicker } from '../LanguagePicker';

const state = vi.hoisted(() => ({ language: 'en', setLanguage: vi.fn() }));
vi.mock('../LearningCenterContext', () => ({
  useLearningCenter: () => ({ uiLanguage: state.language, setUiLanguage: state.setLanguage }),
}));

beforeEach(() => {
  state.language = 'en';
  state.setLanguage.mockReset();
});

it('localizes a failed sync in the currently selected interface language', async () => {
  state.setLanguage.mockRejectedValue(new Error('offline'));
  const { rerender } = render(<LanguagePicker />);
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Interface language' }), 'vi');
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Unable to sync language.'));
  state.language = 'vi';
  rerender(<LanguagePicker />);
  expect(screen.getByRole('combobox', { name: 'Ngôn ngữ giao diện' })).toHaveValue('vi');
  expect(screen.getByRole('status')).toHaveTextContent('Không thể đồng bộ ngôn ngữ.');
});
