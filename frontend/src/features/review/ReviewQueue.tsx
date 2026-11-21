import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { SelectField } from '../../shared/SelectField';
import { studentName } from '../classes/studentData';
import { useWorkspace } from '../sections/workspaceStore';
import type { ReviewWork } from './types';
import styles from './ReviewPage.module.css';

const nameKey = (name: string) => name.toLocaleLowerCase('ru').replace(/ё/gu, 'е').split(/\s+/u).filter(Boolean).sort().join(' ');

const tidyTitle = (title: string) => {
  const cleaned = title
    .replace(/E2E/giu, '')
    .replace(/fallback/giu, '')
    .replace(/камера/giu, '')
    .replace(/повтор загрузки|история попыток|мобильная сдача/giu, '')
    .replace(/mwp[a-z0-9]+/giu, '')
    .replace(/\d{8,}/gu, '')
    .replace(/\s{2,}/gu, ' ')
    .trim();
  return cleaned || 'Работа';
};

export interface WorkNav {
  index: number;
  total: number;
  previousId: string | null;
  nextId: string | null;
}

interface Props {
  queue: readonly ReviewWork[];
  work: ReviewWork;
  focusStudent?: string;
  onChoose: (id: string) => void;
  onNavChange: (nav: WorkNav) => void;
}

const unique = (values: readonly string[]) => [...new Set(values.filter(Boolean))].sort((left, right) => left.localeCompare(right, 'ru'));

export const ReviewQueue = memo(function ReviewQueue({ queue, work, focusStudent = '', onChoose, onNavChange }: Props) {
  const { students: roster } = useWorkspace();
  const knownNames = useMemo(() => new Map(roster.map((person) => [nameKey(studentName(person)), studentName(person)])), [roster]);
  const pupil = useCallback((name: string) => knownNames.get(nameKey(name)) ?? name.trim(), [knownNames]);
  const [className, setClassName] = useState('');
  const [subject, setSubject] = useState('');
  const [student, setStudent] = useState(() => focusStudent ? focusStudent.trim() : '');
  useEffect(() => { setStudent(focusStudent ? pupil(focusStudent) : ''); }, [focusStudent, pupil]);
  const classes = useMemo(() => unique(queue.map((item) => item.className)), [queue]);
  const subjects = useMemo(() => unique(queue.filter((item) => !className || item.className === className).map((item) => item.subject ?? '')), [className, queue]);
  const students = useMemo(() => unique(queue.filter((item) => (!className || item.className === className) && (!subject || item.subject === subject)).map((item) => pupil(item.student))), [className, pupil, queue, subject]);
  const visible = useMemo(() => queue.filter((item) => (!className || item.className === className)
    && (!subject || item.subject === subject)
    && (!student || pupil(item.student) === student)), [className, pupil, queue, student, subject]);
  const index = visible.findIndex((item) => item.id === work.id);
  useEffect(() => {
    const first = visible[0];
    if (!first || index >= 0) return;
    onChoose(first.id);
  }, [index, onChoose, visible]);
  useEffect(() => {
    onNavChange({
      index,
      total: visible.length,
      previousId: index > 0 ? visible[index - 1]?.id ?? null : null,
      nextId: index >= 0 && index < visible.length - 1 ? visible[index + 1]?.id ?? null : null,
    });
  }, [index, onNavChange, visible]);

  return (
    <section className={styles.queue} aria-label="Очередь работ">
      <div className={styles.queue__title}>
        <h2>{tidyTitle(work.title)}</h2>
        <p>{[pupil(work.student), work.className, work.subject].filter(Boolean).join(' · ')}</p>
      </div>
      <div className={styles.queue__filters}>
        <SelectField hideLabel label="Класс" size="sm" value={className} onChange={setClassName}
          options={[{ value: '', label: 'Все классы' }, ...classes.map((name) => ({ value: name, label: name }))]} />
        <SelectField hideLabel label="Предмет" size="sm" value={subject} onChange={setSubject}
          options={[{ value: '', label: 'Все предметы' }, ...subjects.map((name) => ({ value: name, label: name }))]} />
        <SelectField hideLabel label="Ученик" size="sm" value={student} onChange={setStudent}
          options={[{ value: '', label: 'Все ученики' }, ...students.map((name) => ({ value: name, label: name }))]} />
      </div>
    </section>
  );
});
