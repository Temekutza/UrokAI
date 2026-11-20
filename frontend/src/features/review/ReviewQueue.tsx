import { memo, useCallback, type ChangeEvent } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import type { ReviewWork } from './types';
import styles from './ReviewPage.module.css';

interface Props {
  queue: readonly ReviewWork[];
  work: ReviewWork;
  position: number;
  onChoose: (id: string) => void;
  onPrevious: () => void;
  onNext: () => void;
}

const describe = (work: ReviewWork) => {
  const { status, draftSaved } = work;
  if (draftSaved) return ' · черновик';
  if (status === 'completed') return ' · проверено';
  if (status === 'recheck') return work.submissionId ? ' · на доработке' : ' · на перепроверке';
  return '';
};

export const ReviewQueue = memo(function ReviewQueue({ queue, work, position, onChoose, onPrevious, onNext }: Props) {
  const choose = useCallback((event: ChangeEvent<HTMLSelectElement>) => onChoose(event.currentTarget.value), [onChoose]);

  return (
    <section className={styles.queue} aria-label="Очередь работ">
      <div>
        <h2>{work.title}</h2>
        <p>{[work.className, work.subject].filter(Boolean).join(' · ')}</p>
      </div>
      <div className={styles.queue__controls}>
        <span className={styles.queue__badge}>Демо-данные</span>
        <label className={styles.queue__student}>
          <select value={work.id} onChange={choose} aria-label="Работа ученика">
            {queue.map((item) => <option key={item.id} value={item.id}>{item.student} · {item.title}{describe(item)}</option>)}
          </select>
          <OutlineIcon name="down" size={16} />
        </label>
        <div className={styles.queue__arrows}>
          <button type="button" onClick={onPrevious} disabled={position <= 1} aria-label="Предыдущая работа"><OutlineIcon name="arrowLeft" size={19} /></button>
          <button type="button" onClick={onNext} disabled={position >= queue.length} aria-label="Следующая работа"><OutlineIcon name="arrow" size={19} /></button>
        </div>
        <div className={styles.queue__position}>
          <span role="status" aria-atomic="true">{position} из {queue.length} работ</span>
          <progress value={position} max={queue.length} aria-label="Позиция в очереди" />
        </div>
      </div>
    </section>
  );
});
