// Decode a single local take, never the video's audio. The waveform is
// an amplitude preview only and is not used for pronunciation scoring.
export async function clipPeaks(blob: Blob) {
  const decoder = new OfflineAudioContext(1, 1, 16000);
  const decoded = await decoder.decodeAudioData(await blob.arrayBuffer());
  const data = decoded.getChannelData(0);
  const bins = Array.from({ length: 48 }, (_, i) => {
    const start = Math.floor((data.length * i) / 48),
      end = Math.floor((data.length * (i + 1)) / 48);
    let sum = 0;
    for (let j = start; j < end; j++) sum += data[j]! ** 2;
    return Math.sqrt(sum / Math.max(1, end - start));
  });
  const peak = Math.max(0.005, ...bins);
  return { duration: decoded.duration, levels: bins.map((value) => Math.max(2, Math.round((28 * value) / peak))) };
}
