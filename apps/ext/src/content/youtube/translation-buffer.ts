import type { DataRecord } from '@vocamori/shared';
type TranscriptLine = { time: number; source: string };

export interface CaptionRequest {
  source: string;
  sourceLanguage: string;
  language: string;
  engine: string;
  context?: string;
}

type Reply = (value: DataRecord) => void;
type Job = { request: CaptionRequest; listeners: Reply[] };
const keyOf = (r: CaptionRequest) => JSON.stringify([r.sourceLanguage, r.language, r.engine, r.source, r.context]);

// Never use a later sentence as the translated text. Context is bounded and
// only meaningful to the contextual engine on an opted-in timed track.
export function withNeighbors(request: CaptionRequest, lines: TranscriptLine[], i: number): CaptionRequest {
  if (i < 0 || request.engine !== 'siliconflow' || request.source.length >= 400) return request;
  const span = Math.floor((400 - request.source.length - 2) / 2);
  if (span < 1) return request;
  const context = [lines[i - 1]?.source.slice(-span), request.source, lines[i + 1]?.source.slice(0, span)]
    .filter(Boolean)
    .join(' ');
  return context === request.source ? request : { ...request, context };
}

// One instance per player. Only foreground requests subscribe to results.
// Preparing a translation must never create a history entry or change a cue.
export function createTranslationBuffer(send: (request: CaptionRequest, reply: Reply) => void) {
  const cache = new Map<string, string>();
  const inflight = new Map<string, Job>();
  const queue = new Map<string, Job>();
  let latency = 0;
  let retryAfter = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rollingSince: number | undefined;
  let lastWindow = '';
  function stopAhead() {
    lastWindow = '';
    for (const [key, job] of queue) if (!job.listeners.length) queue.delete(key);
  }
  function stabilize() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }
  function pump() {
    while (inflight.size < 2 && queue.size) {
      const [key, job] = queue.entries().next().value!;
      queue.delete(key);
      if (!job.listeners.length && Date.now() < retryAfter) continue;
      inflight.set(key, job);
      const start = Date.now();
      send(job.request, (result) => {
        if (inflight.get(key) !== job) return;
        inflight.delete(key);
        if (typeof result.translation === 'string' && result.translation.trim()) {
          latency = latency * 0.7 + (Date.now() - start) * 0.3;
          if (cache.size >= 1000) cache.delete(cache.keys().next().value!);
          cache.set(key, result.translation);
        } else {
          // Back off speculative work on quota or transport failures.
          retryAfter = Date.now() + 15000;
          stopAhead();
        }
        for (const callback of job.listeners) callback(result);
        pump();
      });
    }
  }
  function enqueue(request: CaptionRequest, reply?: Reply) {
    const key = keyOf(request);
    const hit = cache.get(key);
    if (hit) return reply?.({ translation: hit });
    const existing = inflight.get(key) ?? queue.get(key);
    if (existing) {
      if (reply) existing.listeners.push(reply);
      return;
    }
    queue.set(key, { request, listeners: reply ? [reply] : [] });
    pump();
  }
  function present(request: CaptionRequest, reply: Reply, extending = false) {
    stabilize();
    discardQueue();
    lastWindow = '';
    if (!extending) {
      rollingSince = undefined;
      enqueue(request, reply);
      return;
    }
    // Coalesce successive CC appends without starving uninterrupted speech.
    rollingSince ??= Date.now();
    timer = setTimeout(
      () => {
        rollingSince = undefined;
        timer = undefined;
        enqueue(request, reply);
      },
      Math.max(0, Math.min(180, rollingSince + 700 - Date.now())),
    );
  }
  function prepare(lines: TranscriptLine[], index: number, time: number, rate: number, request: CaptionRequest) {
    if (index < 0 || Date.now() < retryAfter) return;
    const seconds = Math.min(45, Math.max(5, (15 + latency / 500) * rate));
    const end = time + seconds;
    const id = JSON.stringify([index, Math.floor(time), rate, request.language, request.engine]);
    if (lastWindow === id) return;
    stopAhead();
    lastWindow = id;
    for (let i = index + 1; i < lines.length && i <= index + 10; i++) {
      const line = lines[i]!;
      if (line.time > end || Date.now() < retryAfter) break;
      enqueue(withNeighbors({ ...request, source: line.source }, lines, i));
    }
  }
  function interrupt() {
    lastWindow = '';
    stabilize();
    rollingSince = undefined;
    discardQueue();
  }
  function discardQueue() {
    const stale = Array.from(queue.values());
    queue.clear();
    for (const job of stale) for (const callback of job.listeners) callback({ error: 'Caption changed' });
  }
  function reset() {
    queue.clear();
    interrupt();
    cache.clear();
    inflight.clear();
    latency = 0;
    retryAfter = 0;
  }
  return { present, prepare, interrupt, reset, stopAhead };
}
