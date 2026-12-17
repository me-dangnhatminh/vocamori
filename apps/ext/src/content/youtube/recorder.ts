import type { UiLanguage } from '@vocamori/shared';

// Keep both the stream and the playback URL out of the shared page DOM.
// The learner grants access to the current YouTube origin in the browser.
export function createRecorder(
  language: () => UiLanguage,
  pauseVideo: () => void,
  compare: () => boolean,
  playBoth?: () => void,
) {
  const panel = document.createElement('div');
  panel.className = 'voice';
  const record = document.createElement('button');
  const listen = document.createElement('button');
  const fallback = document.createElement('button');
  const cancel = document.createElement('button');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  for (const item of [record, listen, fallback, cancel]) item.type = 'button';
  record.className = 'hud-btn active voice-record';
  listen.className = 'hud-btn voice-play';
  listen.setAttribute('data-icon', 'play');
  fallback.className = 'hud-btn voice-text';
  cancel.className = 'hud-btn voice-cancel';
  const both = document.createElement('button');
  both.type = 'button';
  both.className = 'hud-btn voice-compare';
  both.addEventListener('click', () => playBoth?.());
  panel.append(record, listen, status, fallback, both, cancel);
  const supported =
    typeof MediaRecorder !== 'undefined' && typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
  let state: 'ready' | 'pending' | 'recording' | 'finishing' | 'failed' | 'noDevice' | 'playing' | 'playError' =
    'ready';
  let generation = 0;
  let recorder: MediaRecorder | undefined;
  let audio: HTMLAudioElement | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const copy = (en: string, vi: string) => (language() === 'vi' ? vi : en);
  let comparing = false;
  function message() {
    if (!supported) return copy('Recording unavailable in this browser.', 'Trình duyệt chưa hỗ trợ ghi âm.');
    switch (state) {
      case 'failed':
        return copy('Check microphone access or use text.', 'Kiểm tra quyền micro hoặc dùng văn bản.');
      case 'noDevice':
        return copy(
          'No microphone found. Connect one or use text.',
          'Chưa tìm thấy micro. Hãy kết nối hoặc dùng văn bản.',
        );
      case 'playError':
        return copy('Cannot play this clip. Record again.', 'Không phát được bản ghi. Hãy ghi lại.');
      case 'recording':
        return copy('Recording · stops after 30 seconds', 'Đang ghi · tự dừng sau 30 giây');
      default:
        return audio
          ? copy('Leaving this line deletes the clip.', 'Bản ghi sẽ bị xóa khi rời câu này.')
          : copy(
              'Mic access is for YouTube. Audio stays on this device.',
              'Cấp quyền micro cho YouTube. Bản ghi chỉ ở máy bạn.',
            );
    }
  }
  function render(showText = comparing) {
    comparing = showText;
    const recording = state === 'recording';
    // Keep keyboard focus on Record as the browser permission prompt closes.
    record.disabled = !supported;
    record.setAttribute('aria-disabled', String(record.disabled || state === 'pending' || state === 'finishing'));
    record.setAttribute('data-icon', recording ? 'stop' : 'mic');
    record.setAttribute('aria-pressed', String(recording));
    record.textContent = recording
      ? copy('Stop recording', 'Dừng ghi')
      : state === 'pending'
        ? copy('Allow microphone…', 'Chờ cấp quyền…')
        : audio
          ? copy('Record again', 'Ghi lại')
          : copy('Record', 'Ghi âm');
    cancel.hidden = !recording && state !== 'pending';
    cancel.textContent = copy('Cancel', 'Hủy');
    listen.hidden = !audio || recording || record.disabled;
    both.hidden = !playBoth || listen.hidden || state === 'playing';
    both.textContent = copy('Original then mine', 'Nghe mẫu rồi nghe tôi');
    listen.textContent = state === 'playing' ? copy('Stop', 'Dừng phát') : copy('My recording', 'Nghe bản ghi');
    fallback.textContent = comparing
      ? copy('Hide text input', 'Ẩn ô nhập')
      : copy('Compare typed text', 'So sánh bằng văn bản');
    fallback.setAttribute('aria-expanded', String(comparing));
    fallback.hidden = recording || state === 'pending';
    listen.setAttribute('data-icon', state === 'playing' ? 'stop' : 'play');
    const detail = message();
    if (status.textContent !== detail) status.textContent = detail;
  }

  function stopInput() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    if (recorder?.state === 'recording') recorder.stop();
    recorder?.stream.getTracks().forEach((track) => track.stop());
    recorder = undefined;
  }
  function reset() {
    generation++;
    stopInput();
    if (audio) {
      audio.pause();
      URL.revokeObjectURL(audio.src);
      audio = undefined;
    }
    state = 'ready';
    render();
  }
  function interrupt() {
    if (state === 'pending') reset();
    else if (state === 'recording') {
      state = 'finishing';
      stopInput();
    } else if (state === 'playing') {
      audio?.pause();
      state = 'ready';
    }
    render();
  }
  cancel.addEventListener('click', () => {
    if (state !== 'pending' && state !== 'recording') return;
    reset();
    record.focus?.({ preventScroll: true });
  });
  record.addEventListener('click', async (event) => {
    if (!event.isTrusted || !supported || state === 'pending' || state === 'finishing') return;
    if (state === 'recording') return interrupt();
    reset();
    pauseVideo();
    const attempt = generation;
    state = 'pending';
    render();
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (generation !== attempt || !panel.isConnected || document.hidden) {
        stream.getTracks().forEach((track) => track.stop());
        if (generation === attempt) reset();
        return;
      }
      const capture = new MediaRecorder(stream);
      recorder = capture;
      const chunks: Blob[] = [];
      capture.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      capture.onerror = () => {
        if (generation !== attempt) return;
        reset();
        state = 'failed';
        render();
      };
      capture.onstop = () => {
        if (generation !== attempt) return;
        stopInput();
        if (chunks.length) {
          const url = URL.createObjectURL(new Blob(chunks, { type: capture.mimeType }));
          audio = new Audio(url);
          state = 'ready';
        } else state = 'failed';
        render();
      };
      capture.start();
      state = 'recording';
      timer = setTimeout(interrupt, 30000);
    } catch (error) {
      if (!recorder) stream?.getTracks().forEach((track) => track.stop());
      if (generation !== attempt) return;
      reset();
      state = error instanceof Error && error.name === 'NotFoundError' ? 'noDevice' : 'failed';
    }
    render();
  });
  function playMine() {
    if (!audio) return;
    if (state === 'playing') return interrupt();
    pauseVideo();
    const attempt = ++generation;
    audio.onended = () => {
      if (generation === attempt && state === 'playing') interrupt();
    };
    audio.currentTime = 0;
    state = 'playing';
    render();
    void audio.play().catch(() => {
      if (generation !== attempt || state !== 'playing') return;
      state = 'playError';
      render();
    });
  }
  listen.addEventListener('click', playMine);
  fallback.addEventListener('click', () => {
    interrupt();
    render(compare());
  });
  render();
  return { panel, render, reset, interrupt, supported, playMine };
}
