import { memo, useCallback, useLayoutEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react';
import { downloadAttachment } from '../sections/downloadAttachment';
import { formatFileSize } from '../cabinets/assignments/submissionConfig';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { ReviewSwitch } from './ReviewSwitch';
import { ScanPreview } from './ScanPreview';
import type { ReviewWork } from './types';
import styles from './ReviewPage.module.css';

const zoomLevels = [75, 100, 125, 150, 200, 250] as const;
type ZoomLevel = (typeof zoomLevels)[number];

interface Props {
  work: ReviewWork;
  selectedId: string | null;
  showAnnotations: boolean;
  viewport: RefObject<HTMLDivElement | null>;
  onShowAnnotations: (show: boolean) => void;
  onSelect: (id: string) => void;
}

export const ReviewScan = memo(function ReviewScan({ work, selectedId, showAnnotations, viewport, onShowAnnotations, onSelect }: Props) {
  const [zoom, setZoom] = useState<ZoomLevel>(100);
  const zoomIndex = zoomLevels.indexOf(zoom);
  const pendingCenter = useRef<{ x: number; y: number } | null>(null);
  const id = work.id;

  const changeZoom = useCallback((value: ZoomLevel) => {
    if (value === zoom) return;
    const scroller = viewport.current;
    if (scroller) pendingCenter.current = {
      x: (scroller.scrollLeft + scroller.clientWidth / 2) / scroller.scrollWidth,
      y: (scroller.scrollTop + scroller.clientHeight / 2) / scroller.scrollHeight,
    };
    setZoom(value);
  }, [viewport, zoom]);
  const decrease = useCallback(() => changeZoom(zoomLevels[zoomIndex - 1] ?? zoom), [changeZoom, zoom, zoomIndex]);
  const increase = useCallback(() => changeZoom(zoomLevels[zoomIndex + 1] ?? zoom), [changeZoom, zoom, zoomIndex]);
  const chooseZoom = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    const value = zoomLevels.find((item) => String(item) === event.currentTarget.value);
    if (value !== undefined) changeZoom(value);
  }, [changeZoom]);

  useLayoutEffect(() => {
    viewport.current?.scrollTo({ top: 0, left: 0 });
  }, [id, viewport]);
  useLayoutEffect(() => {
    const center = pendingCenter.current;
    const scroller = viewport.current;
    if (center && scroller) {
      scroller.scrollTo({
        left: center.x * scroller.scrollWidth - scroller.clientWidth / 2,
        top: center.y * scroller.scrollHeight - scroller.clientHeight / 2,
      });
    }
    pendingCenter.current = null;
  }, [viewport, zoom]);
  useLayoutEffect(() => {
    const scroller = viewport.current;
    const highlight = scroller?.querySelector('[data-selected-fragment="true"]');
    if (!scroller || !highlight) return;
    const box = highlight.getBoundingClientRect();
    const area = scroller.getBoundingClientRect();
    if (box.top < area.top || box.bottom > area.bottom || box.left < area.left || box.right > area.right) {
      scroller.scrollBy({
        left: box.left + box.width / 2 - area.left - area.width / 2,
        top: box.top + box.height / 2 - area.top - area.height / 2,
      });
    }
  }, [id, selectedId, showAnnotations, viewport]);

  return (
    <section className={styles.scan} aria-labelledby="scan-title">
      <header className={styles.scan__toolbar}>
        <h2 id="scan-title">Работа ученика</h2>
        <div className={styles.scan__tools}>
          {work.scanUrl && <>
            <div className={styles.scan__pages} role="group" aria-label="Страницы скана">
              <button type="button" disabled aria-label="Предыдущая страница"><OutlineIcon name="chevronLeft" size={17} /></button>
              <span>1 из 1</span>
              <button type="button" disabled aria-label="Следующая страница"><OutlineIcon name="chevron" size={17} /></button>
            </div>
            <div className={styles.scan__zoom} role="group" aria-label="Масштаб скана">
              <button type="button" onClick={decrease} disabled={zoomIndex === 0} aria-label="Уменьшить масштаб"><OutlineIcon name="zoomOut" size={20} /></button>
              <label className={styles.scan__zoomSelect}>
                <select value={zoom} onChange={chooseZoom} aria-label="Масштаб скана">
                  {zoomLevels.map((level) => <option key={level} value={level}>{level}%</option>)}
                </select>
                <OutlineIcon name="down" size={14} />
              </label>
              <button type="button" onClick={increase} disabled={zoomIndex === zoomLevels.length - 1} aria-label="Увеличить масштаб"><OutlineIcon name="zoomIn" size={20} /></button>
            </div>
          </>}
          {work.scanUrl && work.annotations.length > 0 && <div className={styles.scan__toggle}>
            <ReviewSwitch checked={showAnnotations} label="Пометки на скане" onChange={onShowAnnotations} />
          </div>}
        </div>
      </header>
      <div ref={viewport} className={styles.scan__viewport} data-zoomed={zoom > 100 || undefined} tabIndex={0} aria-label={work.scanUrl ? "Область скана" : "Текст работы"}>
        {work.scanUrl && <ScanPreview key={work.id} src={work.scanUrl} zoom={zoom} annotations={work.annotations}
          showAnnotations={showAnnotations} selectedId={selectedId} onSelect={onSelect} />}
        {work.answer && <p className={styles.scan__answer}>{work.submissionId && <strong>Комментарий ученика: </strong>}{work.answer}</p>}
        {!!work.attachments?.length && <ul className={styles.scan__files} aria-label="Файлы работы">
          {work.attachments.map(({ id, name, size, file }) => <li key={id}>
            {file ? <button type="button" onClick={() => downloadAttachment(file)}>
              <OutlineIcon name="download" size={17} /> {name} <small>{formatFileSize(size)}</small>
            </button> : <span>{name} <small>{formatFileSize(size)}</small></span>}
          </li>)}
        </ul>}
      </div>
    </section>
  );
});
