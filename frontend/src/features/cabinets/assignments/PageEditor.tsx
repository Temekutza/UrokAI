import { useEffect, useMemo, useState } from 'react';
import { OutlineIcon } from '../../../shared/OutlineIcon';
import {
  defaultAdjustments,
  prepareSubmissionPage,
  type ImageAdjustments,
  type PreparedPage,
  type SubmissionSource,
} from './submissionImage';
import styles from './StudentAssignmentsPage.module.css';
import cabinet from '../Cabinet.module.css';

const cropLabels = {
  top: 'Сверху',
  right: 'Справа',
  bottom: 'Снизу',
  left: 'Слева',
} as const;

export function PageEditor({ file, sourceType, clientId, initial, onCancel, onConfirm }: {
  file: File;
  sourceType: SubmissionSource;
  clientId?: string;
  initial?: ImageAdjustments;
  onCancel: () => void;
  onConfirm: (page: PreparedPage) => void;
}) {
  const [adjustments, setAdjustments] = useState<ImageAdjustments>(initial ?? defaultAdjustments());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sourceUrl = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(sourceUrl), [sourceUrl]);

  const rotate = () => setAdjustments((current) => ({
    ...current,
    rotation: ((current.rotation + 90) % 360) as ImageAdjustments['rotation'],
  }));
  const confirm = async () => {
    setBusy(true);
    setError('');
    try {
      onConfirm(await prepareSubmissionPage(file, sourceType, adjustments, undefined, clientId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Страницу не удалось подготовить.');
      setBusy(false);
    }
  };

  return <section className={styles.editor} role="dialog" aria-modal="true" aria-label="Проверить страницу">
    <header className={styles.editor__header}>
      <button type="button" onClick={onCancel} disabled={busy} aria-label="Назад"><OutlineIcon name="arrowLeft" size={23} /></button>
      <strong>Проверьте страницу</strong>
      <button type="button" onClick={() => void confirm()} disabled={busy}>Готово</button>
    </header>
    <div className={styles.editor__preview} style={{ pointerEvents: 'none' }}>
      <div className={styles.editor__image} style={{ transform: `rotate(${adjustments.rotation}deg)` }}>
        <img src={sourceUrl} alt="Предпросмотр страницы" style={{ pointerEvents: 'none' }} />
        <div className={styles.editor__crop} aria-hidden="true" style={{
          top: `${adjustments.crop.top}%`,
          right: `${adjustments.crop.right}%`,
          bottom: `${adjustments.crop.bottom}%`,
          left: `${adjustments.crop.left}%`,
        }} />
      </div>
    </div>
    <div className={styles.editor__controls}>
      <button type="button" className={`${cabinet.button} ${styles.editor__rotate}`} style={{ position: 'relative', zIndex: 10 }}
        onClick={rotate} disabled={busy}>
        <OutlineIcon name="transform" size={18} /> Повернуть 90°
      </button>
      <fieldset>
        <legend>Обрезать края</legend>
        <div className={styles.editor__sliders}>
          {(Object.keys(cropLabels) as (keyof typeof cropLabels)[]).map((side) => <label key={side}>
            <span>{cropLabels[side]} · {adjustments.crop[side]}%</span>
            <input type="range" min="0" max="22" step="1" value={adjustments.crop[side]} disabled={busy}
              onChange={(event) => {
                const value = Number((event.target as HTMLInputElement).value);
                setAdjustments((current) => ({
                  ...current,
                  crop: { ...current.crop, [side]: value },
                }));
              }} />
          </label>)}
        </div>
      </fieldset>
      <fieldset>
        <legend>Читаемость</legend>
        <div className={styles.editor__modes}>
          {([
            ['original', 'Оригинал'],
            ['auto', 'Авто'],
            ['contrast', 'Контрастный'],
          ] as const).map(([value, label]) => <label key={value}>
            <input type="radio" name="image-mode" checked={adjustments.mode === value} disabled={busy}
              onChange={() => setAdjustments((current) => ({ ...current, mode: value }))} />
            {label}
          </label>)}
        </div>
      </fieldset>
      <p className={styles.submission__hint}>Проверьте цифры, знаки, дроби и тонкие линии. «Авто» не гарантирует качество распознавания.</p>
      {error && <p className={styles.submission__issues} role="alert">{error}</p>}
      <div className={styles.submission__actions}>
        <button type="button" className={cabinet.button} onClick={onCancel} disabled={busy}>Повторить выбор</button>
        <button type="button" className={cabinet.button} data-variant="primary" disabled={busy} onClick={() => void confirm()}>
          <OutlineIcon name="tick" size={18} /> {busy ? 'Готовим…' : 'Подтвердить страницу'}
        </button>
      </div>
    </div>
  </section>;
}
