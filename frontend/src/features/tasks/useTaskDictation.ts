import { useEffect, useRef, useState } from 'react';

interface SpeechInput {
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const voiceWindow = window as Window & {
  SpeechRecognition?: new () => SpeechInput;
  webkitSpeechRecognition?: new () => SpeechInput;
};

export function useTaskDictation(onText: (phrase: string) => void) {
  const recognition = useRef<SpeechInput>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const SpeechRecognition = voiceWindow.SpeechRecognition ?? voiceWindow.webkitSpeechRecognition;

  useEffect(() => () => {
    const active = recognition.current;
    if (active) {
      active.onend = active.onerror = active.onresult = null;
      active.abort();
    }
  }, []);

  const toggle = () => {
    if (recognition.current) { recognition.current.stop(); return; }
    if (!SpeechRecognition) return;
    setError('');
    const speech = new SpeechRecognition();
    speech.lang = 'ru-RU';
    speech.onresult = (event) => { const phrase = event.results[0]?.[0]?.transcript; if (phrase) onText(phrase); };
    speech.onerror = () => setError('Не удалось распознать речь. Проверьте доступ к микрофону или введите текст.');
    speech.onend = () => {
      recognition.current = null;
      setListening(false);
    };
    try {
      speech.start();
      recognition.current = speech;
      setListening(true);
    } catch {
      setError('Не удалось включить микрофон. Введите текст.');
    }
  };

  return { supported: Boolean(SpeechRecognition), listening, error, toggle };
}

