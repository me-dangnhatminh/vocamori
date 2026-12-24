import { useEffect, useRef, useState } from 'react';
import {
  normalizeVoiceEngine,
  SPEECH_RATES,
  VOICE_ENGINES,
  t,
  type UiLanguage,
  type UserPreferences,
} from '@vocamori/shared';
import { playSpeech } from './speech';
import { Button, Select } from '@vocamori/ui';

export type VoicePreferences = Pick<UserPreferences, 'voiceEngine' | 'pronunciationAccent' | 'speechRate'>;

export function VoiceSettings({
  draft: { voiceEngine, pronunciationAccent, speechRate, sourceLanguage },
  uiLanguage,
  disabled,
  onChange,
}: {
  draft: VoicePreferences & Pick<UserPreferences, 'sourceLanguage'>;
  uiLanguage: UiLanguage;
  disabled: boolean;
  onChange: (patch: Partial<VoicePreferences>) => void;
}) {
  const copy = (en: string, vi: string) => (uiLanguage === 'vi' ? vi : en);
  const labels = {
    auto: copy('Auto', 'Tự động'),
    google: 'Google',
    microsoft: 'Microsoft',
    system: copy('System', 'Hệ thống'),
  };
  const language = sourceLanguage === 'vi' ? 'vi' : 'en';
  const sample = language === 'vi' ? 'Hôm nay tôi học một từ mới.' : 'I learned a new word today.';
  const [state, setState] = useState<'idle' | 'playing' | 'error'>('idle');
  const cancel = useRef<() => void>(undefined);

  useEffect(() => {
    setState('idle');
    return () => cancel.current?.();
  }, [voiceEngine, pronunciationAccent, speechRate, language, disabled]);

  function togglePreview() {
    if (state === 'playing') {
      cancel.current?.();
      setState('idle');
      return;
    }
    setState('playing');
    cancel.current = playSpeech({
      language,
      text: sample,
      voiceEngine,
      pronunciationAccent,
      speechRate,
      onEnd: () => setState('idle'),
      onError: () => setState('error'),
    });
  }

  const playing = state === 'playing';
  return (
    <fieldset disabled={disabled} className="vm-voice-settings">
      <legend>{copy('Pronunciation', 'Phát âm')}</legend>
      <div className="lc-settings-fields lc-settings-trio">
        <label>
          {copy('Voice', 'Giọng đọc')}
          <Select
            aria-describedby="settings-voice-hint"
            value={voiceEngine}
            onChange={(event) => onChange({ voiceEngine: normalizeVoiceEngine(event.target.value) })}
          >
            {VOICE_ENGINES.map((engine) => (
              <option key={engine} value={engine}>
                {labels[engine]}
              </option>
            ))}
          </Select>
        </label>
        <label>
          {copy('English accent', 'Giọng tiếng Anh')}
          <Select
            value={pronunciationAccent}
            onChange={(event) => onChange({ pronunciationAccent: event.target.value === 'UK' ? 'UK' : 'US' })}
          >
            <option value="US">{copy('American (US)', 'Anh Mỹ (US)')}</option>
            <option value="UK">{copy('British (UK)', 'Anh Anh (UK)')}</option>
          </Select>
        </label>
        <label>
          {copy('Speed', 'Tốc độ đọc')}
          <Select value={speechRate} onChange={(event) => onChange({ speechRate: Number(event.target.value) })}>
            {SPEECH_RATES.map((rate) => (
              <option key={rate} value={rate}>
                {rate}×
              </option>
            ))}
          </Select>
        </label>
      </div>
      <p id="settings-voice-hint" className="lc-settings-voice-hint">
        {voiceEngine === 'system'
          ? copy('Uses only voices installed on this device.', 'Chỉ dùng giọng đọc đã cài trên thiết bị này.')
          : copy(
              'Your browser may send text to an online voice service. If the selected voice is unavailable, another voice may play.',
              'Trình duyệt có thể gửi văn bản đến dịch vụ đọc trực tuyến. Nếu thiếu giọng đã chọn, bạn sẽ nghe giọng khác khi có thể.',
            )}
      </p>
      <div className="lc-settings-preview">
        <Button
          variant="outline"
          leftIcon={
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              aria-hidden="true"
            >
              {playing ? (
                <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" />
              ) : (
                <path d="M11 4 6 9H3v6h3l5 5zM15 9a4 4 0 0 1 0 6M18 5a9 9 0 0 1 0 14" />
              )}
            </svg>
          }
          onClick={togglePreview}
          aria-describedby="settings-voice-sample"
        >
          {playing ? copy('Stop preview', 'Dừng nghe thử') : copy('Preview voice', 'Nghe thử')}
        </Button>
        <span id="settings-voice-sample" lang={language}>
          “{sample}”
        </span>
      </div>
      {state === 'error' && <p role="alert">{t(uiLanguage, 'speechUnavailable')}</p>}
    </fieldset>
  );
}
