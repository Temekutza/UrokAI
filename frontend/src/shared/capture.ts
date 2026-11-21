/** Уровень, с которого буфер ещё считается речью. Среднее по всему буферу глушило тихие слоги. */
export const SPEECH_RMS = 0.006;
/** Ниже этого запись уже идёт и ждёт настоящую паузу, а не провал между слогами. */
export const SPEECH_HOLD_RMS = 0.003;
/** Короткая яма в громкости не копится в паузу конца фразы. */
export const HANG_MS = 400;
/** Пауза внутри фразы: кусок уже можно показать в поле, запись ещё не кончается. */
export const PREVIEW_QUIET_MS = 700;
/** Если паузы нет, всё равно показывать текст, не дожидаясь конца. */
export const PREVIEW_CHUNK_MS = 2500;
/** Пауза, после которой фраза отправляется. */
export const QUIET_MS = 5000;
export const MAX_CAPTURE_MS = 60000;

export type CaptureBucket = {
  heard: boolean;
  quiet: number;
  elapsed: number;
  hang?: number;
  chunkHeard: boolean;
  chunkQuiet: number;
  chunkElapsed: number;
};

export function frameLevel(samples: ArrayLike<number>): number {
  const frame = 480;
  const length = samples.length;
  if (!length) return 0;
  let peak = 0;
  for (let i = 0; i < length; i += frame) {
    const end = Math.min(i + frame, length);
    let sum = 0;
    for (let j = i; j < end; j += 1) sum += (samples[j] ?? 0) * (samples[j] ?? 0);
    const rms = Math.sqrt(sum / (end - i));
    if (rms > peak) peak = rms;
  }
  return peak;
}

export function noteCapture(bucket: CaptureBucket, rms: number, ms: number): 'continue' | 'preview' | 'finish' {
  bucket.elapsed += ms;
  bucket.chunkElapsed += ms;
  const gate = bucket.heard ? SPEECH_HOLD_RMS : SPEECH_RMS;
  if (rms >= gate) {
    bucket.heard = true;
    bucket.chunkHeard = true;
    bucket.quiet = 0;
    bucket.chunkQuiet = 0;
    bucket.hang = HANG_MS;
  } else if (bucket.heard) {
    if (bucket.chunkHeard) bucket.chunkQuiet += ms;
    const hang = bucket.hang ?? 0;
    if (hang >= ms) bucket.hang = hang - ms;
    else {
      bucket.quiet += ms - hang;
      bucket.hang = 0;
    }
  }
  if ((bucket.heard && bucket.quiet >= QUIET_MS) || bucket.elapsed >= MAX_CAPTURE_MS) return 'finish';
  if (bucket.chunkHeard && (bucket.chunkQuiet >= PREVIEW_QUIET_MS || bucket.chunkElapsed >= PREVIEW_CHUNK_MS)) {
    bucket.chunkHeard = false;
    bucket.chunkQuiet = 0;
    bucket.chunkElapsed = 0;
    return 'preview';
  }
  return 'continue';
}

export function encodePcm16(chunks: readonly Float32Array[], rate: number): Int16Array {
  let length = 0;
  for (const chunk of chunks) length += chunk.length;
  if (!length || !rate) return new Int16Array();
  const merged = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  const target = 16000;
  const outLength = Math.max(1, Math.round((merged.length * target) / rate));
  const pcm = new Int16Array(outLength);
  const ratio = rate / target;
  for (let i = 0; i < outLength; i += 1) {
    const src = i * ratio;
    const left = Math.floor(src);
    const frac = src - left;
    const a = merged[left] ?? 0;
    const b = merged[Math.min(left + 1, merged.length - 1)] ?? a;
    const sample = Math.max(-1, Math.min(1, a + (b - a) * frac));
    pcm[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return pcm;
}
