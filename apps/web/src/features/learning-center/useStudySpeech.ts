import { useCallback, useEffect, useRef } from 'react';
import { playSpeech } from '@vocamori/learning-ui/speech';
import { useLearningCenter } from './LearningCenterContext';

type Playback = Pick<Parameters<typeof playSpeech>[0], 'text' | 'language' | 'audioUrl' | 'onError' | 'isCurrent'>;

export function useStudySpeech() {
  const {
    preferences: { pronunciationAccent, voiceEngine, speechRate },
    user,
  } = useLearningCenter();
  const playback = useRef<() => void>(undefined);
  const cancel = useCallback(() => playback.current?.(), []);
  useEffect(() => cancel, [cancel, user?.id]);

  function play(options: Playback) {
    playback.current = playSpeech({ ...options, pronunciationAccent, voiceEngine, speechRate });
  }

  return { play, cancel };
}
