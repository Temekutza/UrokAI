import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { SelectField } from '../../shared/SelectField';
import { OutlineIcon } from '../../shared/OutlineIcon';
import type { ReviewWork } from './types';
import styles from './ReviewPage.module.css';

interface Props {
  queue: readonly ReviewWork[];
  work: ReviewWork;
  focusStudent?: string;
  onChoose: (id: string) => void;
}

const describe = (work: ReviewWork) => {
  const { status, draftSaved } = work;
  if (draftSaved) return ' · черновик';
  if (status === 'completed') return work.grade ? ` · оценка ${work.grade}` : ' · проверено';
  if (status === 'recheck') return work.submissionId ? ' · на доработке' : ' · на перепроверке';
  return '';
};

const unique = (values: readonly string[]) => [...new Set(values.filter(Boolean))].sort((left, right) => left.localeCompare(right, 'ru'));

export const ReviewQueue = memo(function ReviewQueue({ queue, work, focusStudent = '', onChoose }: Props) {
  const choose = useCallback((value: string) => onChoose(value), [onChoose]);
  const [className, setClassName] = useState('');
  const [subject, setSubject] = useState('');
  const [student, setStudent] = useState(focusStudent);
  useEffect(() => { setStudent(focusStudent); }, [focusStudent]);
  const classes = useMemo(() => unique(queue.map((item) => item.className)), [queue]);
  const subjects = useMemo(() => unique(queue.filter((item) => !className || item.className === className).map((item) => item.subject ?? '')), [className, queue]);
  const students = useMemo(() => unique(queue.filter((item) => (!className || item.className === className) && (!subject || item.subject === subject)).map((item) => item.student)), [className, queue, subject]);
  const visible = useMemo(() => queue.filter((item) => (!className || item.className === className)
    && (!subject || item.subject === subject)
    && (!student || item.student === student)), [className, queue, student, subject]);
  const index = visible.findIndex((item) => item.id === work.id);
  useEffect(() => {
    const first = visible[0];
    if (!first || index >= 0) return;
    onChoose(first.id);
  }, [index, onChoose, visible]);
  const step = (offset: number) => {
    const next = visible[index + offset];
    if (next) choose(next.id);
  };

  return (
    <section className={styles.queue} aria-label="Очередь работ">
      <div className={styles.queue__title}>
        <h2>{work.title}</h2>
        <p>{[work.student, work.className, work.subject].filter(Boolean).join(' · ')}</p>
      </div>
      <div className={styles.queue__nav}>
        <button type="button" onClick={() => step(-1)} disabled={index <= 0} aria-label="Предыдущая работа"><OutlineIcon name="arrowLeft" size={18} /></button>
        <span role="status">{index >= 0 ? index + 1 : 0} из {visible.length}</span>
        <button type="button" onClick={() => step(1)} disabled={index < 0 || index >= visible.length - 1} aria-label="Следующая работа"><OutlineIcon name="arrow" size={18} /></button>
      </div>
      <div className={styles.queue__filters}>
        <SelectField hideLabel label="Класс" size="sm" value={className} onChange={setClassName}
          options={[{ value: '', label: 'Все классы' }, ...classes.map((name) => ({ value: name, label: name }))]} />
        <SelectField hideLabel label="Предмет" size="sm" value={subject} onChange={setSubject}
          options={[{ value: '', label: 'Все предметы' }, ...subjects.map((name) => ({ value: name, label: name }))]} />
        <SelectField hideLabel label="Ученик" size="sm" value={student} onChange={setStudent}
          options={[{ value: '', label: 'Все ученики' }, ...students.map((name) => ({ value: name, label: name }))]} />
        <SelectField hideLabel label="Работа" size="sm" value={visible.some((item) => item.id === work.id) ? work.id : ''} onChange={choose}
          options={visible.map((item) => ({ value: item.id, label: `${item.student} · ${item.title}${describe(item)}` }))} />
      </div>
    </section>
  );
});
