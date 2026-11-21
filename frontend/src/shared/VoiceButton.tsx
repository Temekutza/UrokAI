import { cloneElement, useEffect, useRef, useState, type ReactElement, type Ref } from 'react';
import { OutlineIcon } from './OutlineIcon';
import { startListening } from './voice';
import styles from './voice.module.css';

type Listening = { stop: (mode?: 'send' | 'cancel') => void };
type Field = HTMLInputElement | HTMLTextAreaElement;

const quiet = new Set(['', 'Слушаю…', 'Распознаю…']);

function writeField(node: Field | null, value: string) {
  if (!node || node.disabled) return;
  const limit = node.maxLength > 0 ? node.maxLength : value.length;
  const next = value.slice(0, limit);
  const prototype = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, 'value')?.set?.call(node, next);
  node.dispatchEvent(new Event('input', { bubbles: true }));
}

export function VoiceButton({ getValue, setValue, allow }: {
  getValue: () => string;
  setValue: (value: string) => void;
  allow?: () => boolean;
}) {
  const [recording, setRecording] = useState(false);
  const [status, setStatus] = useState('');
  const stopRef = useRef<Listening | null>(null);
  const baseRef = useRef('');

  useEffect(() => () => stopRef.current?.stop('cancel'), []);

  const toggle = (event: { preventDefault: () => void; stopPropagation: () => void }) => {
    event.preventDefault();
    event.stopPropagation();
    if (stopRef.current) {
      stopRef.current.stop('send');
      return;
    }
    if (allow && !allow()) return;
    baseRef.current = getValue().trim();
    setRecording(true);
    setStatus('');
    stopRef.current = startListening({
      onText: (text) => {
        const base = baseRef.current;
        setValue(text ? (base ? `${base} ${text}` : text) : base);
      },
      onStatus: setStatus,
      onEnd: () => {
        stopRef.current = null;
        setRecording(false);
      },
    });
  };

  return (
    <>
      <button type="button" className={styles.mic} aria-pressed={recording}
        aria-label={recording ? 'Остановить запись' : 'Голосовой ввод'} title="Голосовой ввод" onClick={toggle}>
        <OutlineIcon name="mic" size={18} />
      </button>
      {status && !quiet.has(status) && <span className={styles.status} role="alert">{status}</span>}
    </>
  );
}

export function VoiceField({ children }: { children: ReactElement }) {
  const field = useRef<Field>(null);
  const existing = (children.props as { ref?: Ref<Field> }).ref;
  const control = cloneElement(children as ReactElement<{ ref?: Ref<Field> }>, {
    ref: (node: Field | null) => {
      field.current = node;
      if (typeof existing === 'function') existing(node);
      else if (existing) existing.current = node;
    },
  });
  return (
    <span className={styles.wrap}>
      {control}
      <VoiceButton
        allow={() => !field.current?.disabled}
        getValue={() => field.current?.value ?? ''}
        setValue={(value) => writeField(field.current, value)}
      />
    </span>
  );
}
