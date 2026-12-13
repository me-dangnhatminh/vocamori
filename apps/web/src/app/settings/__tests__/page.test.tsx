import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SettingsPage from '../../../features/preferences/SettingsPage';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  updatePreferences: vi.fn(),
  setUiLanguage: vi.fn(),
  setTheme: vi.fn(),
  state: {
    ready: true,
    user: { id: 'user-1', email: 'learner@example.test' } as { id: string; email: string } | null,
    uiLanguage: 'en' as 'en' | 'vi',
    preferences: {
      sourceLanguage: 'en',
      targetLanguage: 'vi',
      translationEngine: 'google',
      captionEngine: 'google',
      siliconflowModel: '',
    },
  },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock('../../../features/learning-center/LearningCenterNav', () => ({
  LearningCenterNav: () => <nav aria-label="Learning Center" />,
}));
vi.mock('../../../features/learning-center/LearningCenterContext', () => ({
  useLearningCenter: () => ({
    ...mocks.state,
    updatePreferences: mocks.updatePreferences,
    setUiLanguage: mocks.setUiLanguage,
  }),
}));
vi.mock('@lingora/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@lingora/ui')>()),
  useTheme: () => ({ theme: 'light', setTheme: mocks.setTheme }),
}));

beforeEach(() => {
  mocks.state.ready = true;
  mocks.state.user = { id: 'user-1', email: 'learner@example.test' };
  mocks.state.uiLanguage = 'en';
  mocks.state.preferences = {
    sourceLanguage: 'en',
    targetLanguage: 'vi',
    translationEngine: 'google',
    captionEngine: 'google',
    siliconflowModel: '',
  };
  mocks.updatePreferences.mockReset().mockResolvedValue(undefined);
  mocks.setUiLanguage.mockReset().mockResolvedValue(undefined);
});

describe('Settings page', () => {
  it('populates settings and displays the signed-in account', () => {
    render(<SettingsPage />);
    expect(screen.getByLabelText('Learning language')).toHaveValue('en');
    expect(screen.getByLabelText('Translate into')).toHaveValue('vi');
    expect(screen.getByText('learner@example.test')).toBeInTheDocument();
  });

  it('saves the selected engines and SiliconFlow model', async () => {
    render(<SettingsPage />);
    await userEvent.selectOptions(screen.getByLabelText('Text translation engine'), 'siliconflow');
    await userEvent.selectOptions(screen.getByLabelText('Caption translation engine'), 'mymemory');
    await userEvent.type(screen.getByRole('textbox', { name: /SiliconFlow model/ }), 'Qwen/custom-model');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(mocks.updatePreferences).toHaveBeenCalledWith(
      expect.objectContaining({
        translationEngine: 'siliconflow',
        captionEngine: 'mymemory',
        siliconflowModel: 'Qwen/custom-model',
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Settings saved.');
  });

  it('keeps the form disabled while the save is pending', async () => {
    let finish!: () => void;
    mocks.updatePreferences.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    render(<SettingsPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(screen.getByRole('button', { name: /saving/i })).toBeDisabled();
    expect(screen.getByLabelText('Learning language')).toBeDisabled();
    await act(async () => finish());
    expect(await screen.findByRole('status')).toHaveTextContent('Settings saved.');
  });

  it('shows an error if saving fails', async () => {
    mocks.updatePreferences.mockRejectedValue(new Error('offline'));
    render(<SettingsPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Settings could not be saved.');
  });

  it('synchronizes a changed interface language after other settings save', async () => {
    render(<SettingsPage />);
    await userEvent.selectOptions(screen.getByLabelText('Interface language'), 'vi');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(mocks.setUiLanguage).toHaveBeenCalledWith('vi');
    expect(mocks.updatePreferences.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.setUiLanguage.mock.invocationCallOrder[0]!,
    );
  });

  it('retries language sync after a failure changed the local interface language', async () => {
    mocks.setUiLanguage.mockImplementationOnce(async (language) => {
      mocks.state.uiLanguage = language;
      throw new Error('offline');
    });
    const { rerender } = render(<SettingsPage />);
    await userEvent.selectOptions(screen.getByLabelText('Interface language'), 'vi');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    await screen.findByRole('alert');

    rerender(<SettingsPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Lưu cài đặt' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Đã lưu cài đặt.');
    expect(mocks.setUiLanguage).toHaveBeenCalledTimes(2);
    expect(mocks.setUiLanguage).toHaveBeenLastCalledWith('vi');
  });

  it('does not switch interface language when preference saving fails', async () => {
    mocks.updatePreferences.mockRejectedValue(new Error('offline'));
    render(<SettingsPage />);
    await userEvent.selectOptions(screen.getByLabelText('Interface language'), 'vi');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(mocks.setUiLanguage).not.toHaveBeenCalled();
  });

  it('provides Vietnamese labels when that interface language is active', () => {
    mocks.state.uiLanguage = 'vi';
    render(<SettingsPage />);
    expect(screen.getByRole('heading', { name: 'Cài đặt' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Mô hình SiliconFlow/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu cài đặt' })).toBeInTheDocument();
  });

  it('updates theme without submitting the form', async () => {
    render(<SettingsPage />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Appearance' }), 'dark');
    expect(mocks.setTheme).toHaveBeenCalledWith('dark');
    expect(mocks.updatePreferences).not.toHaveBeenCalled();
  });

  it('redirects a signed-out visitor once the session is ready', () => {
    mocks.state.user = null;
    render(<SettingsPage />);
    expect(mocks.replace).toHaveBeenCalledWith('/');
    expect(screen.queryByRole('heading', { name: 'Settings' })).not.toBeInTheDocument();
  });
});
