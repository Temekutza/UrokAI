import { memo, useCallback, useState, type CSSProperties, type MouseEvent } from 'react';
import type { Annotation } from './types';
import styles from './ReviewPage.module.css';

interface Props {
  src: string;
  kind?: 'image' | 'pdf';
  zoom: number;
  annotations: readonly Annotation[];
  showAnnotations: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export const ScanPreview = memo(function ScanPreview({ src, kind = 'image', zoom, annotations, showAnnotations, selectedId, onSelect }: Props) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const select = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    onSelect(event.currentTarget.value);
  }, [onSelect]);
  const fail = useCallback(() => setFailed(true), []);
  const retry = useCallback(() => { setFailed(false); setAttempt((value) => value + 1); }, []);

  if (failed) return (
    <div className={styles.scan__error}>
      <p role="alert">Не удалось загрузить скан работы.</p>
      <button type="button" onClick={retry}>Повторить загрузку</button>
    </div>
  );

  return (
    <div className={styles.scan__stage}>
      <div className={styles.scan__paper} style={{ '--paper-zoom': zoom / 100 } as CSSProperties}>
        {kind === 'pdf'
          ? <iframe key={attempt} className={styles.scan__image} src={src} title="PDF ученической работы" />
          : <img key={attempt} className={styles.scan__image} src={src} alt="Скан ученической работы" width={720} height={1000} onError={fail} />}
        {showAnnotations && annotations.map(({ id, x, y, width, height, label, status }, index) => (
          <button key={id} type="button" tabIndex={-1} className={styles.scan__annotation} value={id}
            aria-label={`Фрагмент ${index + 1}. ${label}`} aria-pressed={id === selectedId} data-status={status} data-selected-fragment={id === selectedId || undefined}
            style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${width * 100}%`, height: `${height * 100}%` }}
            onClick={select}><span className={styles.scan__fragmentNumber}>{index + 1}</span></button>
        ))}
      </div>
    </div>
  );
});
