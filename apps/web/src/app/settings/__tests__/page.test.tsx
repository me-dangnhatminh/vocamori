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
      speechRate: 1,
      voiceEngine: 'auto',
      pronunciationAccent: 'US',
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
vi.mock('@vocamori/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@vocamori/ui')>()),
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
    speechRate: 1,
    voiceEngine: 'auto',
    pronunciationAccent: 'US',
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

  it('offers English and Vietnamese and preserves saved languages on an engine-only change', async () => {
    mocks.state.preferences.sourceLanguage = 'ja';
    mocks.state.preferences.targetLanguage = 'fr';
    render(<SettingsPage />);
    const source = screen.getByLabelText<HTMLSelectElement>('Learning language');
    const target = screen.getByLabelText<HTMLSelectElement>('Translate into');
    for (const [select, saved] of [
      [source, 'ja'],
      [target, 'fr'],
    ] as const) {
      expect(select).toHaveValue(saved);
      expect(select.selectedOptions[0]).toBeDisabled();
      expect(select.selectedOptions[0]).not.toBeVisible();
      expect(
        Array.from(select.options)
          .filter((option) => !option.disabled && !option.hidden)
          .map((option) => option.value)
          .sort(),
      ).toEqual(['en', 'vi']);
    }

    await userEvent.selectOptions(screen.getByLabelText('Text translation engine'), 'siliconflow');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(mocks.updatePreferences).toHaveBeenLastCalledWith(
      expect.objectContaining({ sourceLanguage: 'ja', targetLanguage: 'fr', translationEngine: 'siliconflow' }),
    );

    await userEvent.selectOptions(source, 'en');
    expect(source.querySelector('option[value="ja"]')).toBeNull();
    expect(target).toHaveValue('fr');
  });

  it('previews draft speech settings without saving and cancels playback on draft change', async () => {
    const british = { name: 'Microsoft (Natural)', lang: 'en-GB', localService: false };
    const speak = vi.fn();
    const cancel = vi.fn();
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        constructor(public text: string) {}
      },
    );
    vi.stubGlobal('speechSynthesis', {
      speak,
      cancel,
      getVoices: () => [{ name: 'Google UK', lang: 'en-GB', localService: false }, british],
    });
    try {
      render(<SettingsPage />);
      const speed = screen.getByRole('combobox', { name: 'Speed' });
      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Voice' }), 'microsoft');
      await userEvent.selectOptions(screen.getByRole('combobox', { name: 'English accent' }), 'UK');
      await userEvent.selectOptions(speed, '0.75');
      const button = screen.getByRole('button', { name: 'Preview voice' });
      await userEvent.click(button);
      expect(speak).toHaveBeenCalledWith(expect.objectContaining({ lang: 'en-GB', voice: british, rate: 0.75 }));
      await userEvent.click(screen.getByRole('button', { name: 'Stop preview' }));
      expect(cancel).toHaveBeenCalledOnce();
      await userEvent.click(button);
      await userEvent.selectOptions(speed, '1.25');
      expect(cancel).toHaveBeenCalledTimes(2);
      expect(button).toHaveAccessibleName('Preview voice');
      expect(mocks.updatePreferences).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
      expect(mocks.updatePreferences).toHaveBeenCalledWith(
        expect.objectContaining({
          voiceEngine: 'microsoft',
          speechRate: 1.25,
          pronunciationAccent: 'UK',
        }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('retains unsaved voice edits on refresh without overwriting other voice choices', async () => {
    const { rerender } = render(<SettingsPage />);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Speed' }), '0.75');
    mocks.state.preferences = { ...mocks.state.preferences, voiceEngine: 'system', pronunciationAccent: 'UK' };
    rerender(<SettingsPage />);
    expect(screen.getByRole('combobox', { name: 'Voice' })).toHaveValue('system');
    expect(screen.getByRole('combobox', { name: 'Speed' })).toHaveValue('0.75');
    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }));
    const [patch] = mocks.updatePreferences.mock.calls[0]!;
    expect(patch.speechRate).toBe(0.75);
    expect(patch).not.toHaveProperty('voiceEngine');
    expect(patch).not.toHaveProperty('pronunciationAccent');
  });

  it('announces an unavailable voice and clears the error when selecting another engine', async () => {
    mocks.state.uiLanguage = 'vi';
    render(<SettingsPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Nghe thử' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Không thể phát âm thanh.');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Giọng đọc' }), 'system');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(mocks.updatePreferences).not.toHaveBeenCalled();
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
