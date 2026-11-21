import { encodePcm16, frameLevel, noteCapture, type CaptureBucket } from './capture';

export const SPEECH_UNAVAILABLE = 'Распознавание речи сейчас недоступно. Напишите текстом.';
export const MIC_DENIED = 'Нет доступа к микрофону. Разрешите его в браузере или напишите текстом.';

type ListenHandlers = {
  onText: (text: string) => void;
  onStatus: (text: string) => void;
  onEnd: () => void;
};

type Session = {
  stream: MediaStream;
  source: MediaStreamAudioSourceNode;
  processor: ScriptProcessorNode;
  mute: GainNode;
  chunks: Float32Array[];
  rate: number;
  bucket: CaptureBucket & { chunks: Float32Array[] };
};

export function startListening(handlers: ListenHandlers): { stop: (mode?: 'send' | 'cancel') => void } {
  let generation = 0;
  let recording = true;
  let finishing = false;
  let failed = false;
  let mode: 'send' | 'cancel' = 'send';
  let session: Session | null = null;
  let chain: Promise<void> = Promise.resolve();
  const parts: string[] = [];
  const AudioCtx = window.AudioContext
    ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const audioContext = AudioCtx ? new AudioCtx() : null;
  void audioContext?.resume();

  const publish = () => {
    handlers.onText(parts.join(' ').replace(/\s+/g, ' ').trim());
  };

  const transcribe = async (chunks: Float32Array[], rate: number) => {
    const pcm = encodePcm16(chunks, rate);
    if (pcm.length < 800) return;
    const current = generation;
    const body = new ArrayBuffer(pcm.byteLength);
    new Uint8Array(body).set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
    chain = chain.then(async () => {
      if (current !== generation) return;
      let response: Response;
      try {
        response = await fetch('/api/speech', {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body,
        });
      } catch {
        if (current === generation) fail(SPEECH_UNAVAILABLE);
        return;
      }
      if (current !== generation) return;
      if (!response.ok) {
        if (response.status === 503) fail(SPEECH_UNAVAILABLE);
        return;
      }
      const data = await response.json() as { text?: string };
      const text = data.text?.trim() ?? '';
      if (!text || current !== generation) return;
      parts.push(text);
      publish();
      if (recording) handlers.onStatus('Слушаю…');
    }).catch(() => undefined);
  };

  const release = (current: Session | null) => {
    if (!current) return;
    current.processor.onaudioprocess = null;
    current.processor.disconnect();
    current.source.disconnect();
    current.mute.disconnect();
    current.stream.getTracks().forEach((track) => track.stop());
  };

  const fail = (message: string) => {
    if (failed) return;
    failed = true;
    recording = false;
    generation += 1;
    release(session);
    session = null;
    handlers.onStatus(message);
    handlers.onEnd();
  };

  const finish = async () => {
    if (finishing) return;
    finishing = true;
    const current = session;
    const chosen = mode;
    session = null;
    recording = false;
    release(current);
    if (chosen === 'cancel') {
      generation += 1;
      handlers.onText('');
      handlers.onStatus('');
      handlers.onEnd();
      return;
    }
    if (current?.bucket.chunkHeard && current.chunks.length) {
      await transcribe(current.chunks.splice(0), current.rate);
    }
    if (failed) return;
    handlers.onStatus('Распознаю…');
    await chain;
    if (failed) return;
    if (parts.length) publish();
    handlers.onStatus(parts.length ? '' : 'Не расслышала. Скажите ещё раз или напишите.');
    handlers.onEnd();
  };

  const openMicrophone = () => {
    const media = navigator.mediaDevices;
    return media.getUserMedia({
      audio: {
        channelCount: { ideal: 1 },
        echoCancellation: { ideal: false },
        noiseSuppression: { ideal: false },
        autoGainControl: { ideal: false },
      },
    }).catch((error: unknown) => {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError' || name === 'TypeError') {
        return media.getUserMedia({ audio: true });
      }
      throw error;
    });
  };

  if (!navigator.mediaDevices?.getUserMedia || !audioContext?.createScriptProcessor) {
    fail(SPEECH_UNAVAILABLE);
    return { stop: () => undefined };
  }

  handlers.onStatus('Слушаю…');
  openMicrophone().then((stream) => {
    if (!recording) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const source = audioContext.createMediaStreamSource(stream);
    const processor = audioContext.createScriptProcessor(4096, 1, 1);
    const mute = audioContext.createGain();
    mute.gain.value = 0.00001;
    const bucket: Session['bucket'] = {
      chunks: [], heard: false, quiet: 0, elapsed: 0, chunkHeard: false, chunkQuiet: 0, chunkElapsed: 0,
    };
    const rate = audioContext.sampleRate || 48000;
    processor.onaudioprocess = (event) => {
      if (!recording) return;
      const input = event.inputBuffer.getChannelData(0);
      bucket.chunks.push(new Float32Array(input));
      const action = noteCapture(bucket, frameLevel(input), (input.length / rate) * 1000);
      if (action === 'preview') {
        void transcribe(bucket.chunks.splice(0), rate);
        return;
      }
      if (action === 'finish') {
        mode = 'send';
        void finish();
      }
    };
    source.connect(processor);
    processor.connect(mute);
    mute.connect(audioContext.destination);
    session = { stream, source, processor, mute, chunks: bucket.chunks, rate, bucket };
  }).catch((error: unknown) => {
    const name = error instanceof DOMException ? error.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      recording = false;
      handlers.onStatus(MIC_DENIED);
      handlers.onEnd();
      return;
    }
    fail(SPEECH_UNAVAILABLE);
  });

  return {
    stop: (next = 'send') => {
      if (!recording) return;
      mode = next;
      void finish();
    },
  };
}
