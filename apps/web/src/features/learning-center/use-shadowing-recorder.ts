'use client';

import { useEffect, useRef, useState } from 'react';

type SpeechRecognitionApi = {
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionApi;
  webkitSpeechRecognition?: new () => SpeechRecognitionApi;
};

type RecorderOptions = {
  context: string;
  enabled: boolean;
  sourceLanguage: string;
  player: { pauseVideo(): void } | null;
  setAttempt(value: string): void;
  clearEvaluation(): void;
  setError(value: string): void;
};

export function useShadowingRecorder({
  context,
  enabled,
  sourceLanguage,
  player,
  setAttempt,
  clearEvaluation,
  setError,
}: RecorderOptions) {
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const [audioCaptureAvailable, setAudioCaptureAvailable] = useState(false);
  const [listening, setListening] = useState(false);
  const [startingRecording, setStartingRecording] = useState(false);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionApi | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingStreamRef = useRef<MediaStream | null>(null);
  const recordingPendingRef = useRef(false);
  const recordingGeneration = useRef(0);
  const recordedAudioUrlRef = useRef<string | null>(null);
  const recordedAudioPlayer = useRef<HTMLAudioElement | null>(null);
  const shadowContext = useRef(context);
  shadowContext.current = context;

  useEffect(() => {
    const browser = window as SpeechWindow;
    setSpeechAvailable(Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition));
    setAudioCaptureAvailable(
      typeof navigator.mediaDevices?.getUserMedia === 'function' && typeof window.MediaRecorder === 'function',
    );
    return () => {
      disposeShadowingCapture();
    };
  }, []);

  function disposeShadowingCapture() {
    recordingGeneration.current += 1;
    recordingPendingRef.current = false;
    releaseShadowingSession();
    discardRecordedAudio(false);
  }

  function releaseShadowingSession() {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        recognition.stop();
      } catch {
        /* The browser may already have ended recognition. */
      }
    }
    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      if (recorder.state !== 'inactive') recorder.stop();
    }
    recordingStreamRef.current?.getTracks().forEach((track) => track.stop());
    recordingStreamRef.current = null;
  }
  function discardRecordedAudio(updateState = true) {
    recordedAudioPlayer.current?.pause();
    if (recordedAudioUrlRef.current) URL.revokeObjectURL(recordedAudioUrlRef.current);
    recordedAudioUrlRef.current = null;
    if (updateState) setRecordedAudioUrl(null);
  }
  function resetShadowingCapture() {
    recordingGeneration.current += 1;
    recordingPendingRef.current = false;
    releaseShadowingSession();
    discardRecordedAudio();
    setListening(false);
    setStartingRecording(false);
  }
  function startSpeechTranscription(context: string) {
    const browser = window as SpeechWindow;
    const Constructor = browser.SpeechRecognition || browser.webkitSpeechRecognition;
    if (!Constructor) return false;
    const recognition = new Constructor();
    recognition.lang = sourceLanguage;
    recognition.onresult = (event) => {
      if (shadowContext.current !== context) return;
      setAttempt(event.results[0]?.[0]?.transcript || '');
      clearEvaluation();
    };
    recognition.onerror = () => {
      if (shadowContext.current === context)
        setError('Voice transcription unavailable. You can type what you said below.');
    };
    recognition.onend = () => {
      if (recognitionRef.current === recognition) recognitionRef.current = null;
      if (!recorderRef.current && shadowContext.current === context) setListening(false);
    };
    try {
      recognition.start();
      recognitionRef.current = recognition;
      return true;
    } catch {
      setError('Voice transcription unavailable. You can type what you said below.');
      return false;
    }
  }
  async function toggleShadowingRecording() {
    if (!enabled || startingRecording) return;
    if (listening) {
      const recorder = recorderRef.current;
      if (recorder?.state === 'recording') recorder.stop();
      const recognition = recognitionRef.current;
      if (recognition) {
        try {
          recognition.stop();
        } catch {
          /* Already stopped. */
        }
      }
      setListening(false);
      return;
    }
    if (recordingPendingRef.current) return;
    const context = shadowContext.current;
    player?.pauseVideo();
    setError('');
    discardRecordedAudio();
    if (!audioCaptureAvailable) {
      if (startSpeechTranscription(context)) setListening(true);
      else setError('Microphone recording is unavailable here. Type your transcript below to compare it.');
      return;
    }
    const generation = ++recordingGeneration.current;
    recordingPendingRef.current = true;
    setStartingRecording(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (
        shadowContext.current !== context ||
        recordingGeneration.current !== generation ||
        !recordingPendingRef.current
      ) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      recordingStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (recorderRef.current !== recorder) return;
        recorderRef.current = null;
        recordingStreamRef.current = null;
        if (recognitionRef.current) {
          try {
            recognitionRef.current.stop();
          } catch {
            /* Recognition may already be ending. */
          }
        }
        setListening(false);
        if (chunks.length > 0 && shadowContext.current === context) {
          const url = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
          discardRecordedAudio();
          recordedAudioUrlRef.current = url;
          setRecordedAudioUrl(url);
        }
      };
      recorder.start();
      setListening(true);
      if (speechAvailable) startSpeechTranscription(context);
    } catch {
      if (recordingGeneration.current === generation) {
        releaseShadowingSession();
        if (shadowContext.current === context)
          setError('Microphone access failed. You can still type what you said below.');
      }
    } finally {
      if (shadowContext.current === context && recordingGeneration.current === generation) {
        recordingPendingRef.current = false;
        setStartingRecording(false);
      }
    }
  }
  async function playOwnRecording() {
    try {
      const audio = recordedAudioPlayer.current;
      if (!audio) return;
      player?.pauseVideo();
      audio.currentTime = 0;
      await audio.play();
    } catch {
      setError('Unable to play this recording. Try recording again.');
    }
  }
  return {
    speechAvailable,
    audioCaptureAvailable,
    listening,
    startingRecording,
    recordedAudioUrl,
    recordedAudioPlayer,
    resetShadowingCapture,
    disposeShadowingCapture,
    toggleShadowingRecording,
    playOwnRecording,
  };
}
