import { useState, type FormEvent } from 'react';
import { createId } from '../../shared/createId';
import { studentName } from '../classes/studentData';
import { ClassOptions } from '../sections/SchoolFields';
import { saveWorkspace, useWorkspace } from '../sections/workspaceStore';
import styles from '../sections/sections.module.css';
import { checkSubmission } from '../../shared/backend';
import { checkCriteria } from './rubric';
import type { ReviewWork } from './types';

export function ReceiveWorkForm({ taskId, onReceived }: { taskId: string | undefined; onReceived: (id: string) => void }) {
  const { assignments, students, classes } = useWorkspace();
  const preset = assignments.find((task) => task.id === taskId && (task.status === 'published' || task.status === 'inProgress'));
  const [classId, setClassId] = useState(() => classes.find(({ name }) => name === preset?.className)?.id ?? '');
  const [assignmentId, setAssignmentId] = useState(preset?.id ?? '');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const current = classes.find(({ id }) => id === classId);
  const active = students.filter((student) => student.classId === classId && !student.archived);
  const available = assignments.filter((task) => task.className === current?.name
    && (task.status === 'published' || task.status === 'inProgress'));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const assignment = available.find(({ id }) => id === assignmentId);
    const student = active.find(({ id }) => id === data.get('student'));
    const text = String(data.get('answer') ?? '').trim();
    const file = data.get('scan');
    const scan = file instanceof File && file.size > 0 ? file : undefined;
    if (!assignment || !student || !current) return;
    if (!text && !scan) { setError('Добавьте ответ или скан.'); return; }
    if (scan && !['image/jpeg', 'image/png', 'image/webp'].includes(scan.type)) {
      setError('Выберите изображение JPG, PNG или WebP.');
      return;
    }
    const criteria = assignment.criteria ?? [];
    setPending(true);
    setError('');
    checkSubmission(text, scan, criteria)
      .then((result) => {
        const note = [result.title, ...result.items].filter(Boolean).join('\n');
        const work: ReviewWork = {
          id: createId(), student: studentName(student), studentId: student.id, className: current.name, title: assignment.title,
          assignmentId, subject: assignment.subject ?? '', receivedAt: new Date().toISOString(), answer: text,
          criteria: checkCriteria(criteria, text), grade: null, status: 'pending', draftSaved: false,
          scanUrl: scan ? URL.createObjectURL(scan) : '', comment: note, annotations: [],
        };
        saveWorkspace((state) => ({
          ...state, reviews: [work, ...state.reviews],
          students: state.students.map((item) => item.id === student.id ? { ...item, lastActivity: work.receivedAt ?? null } : item),
        }));
        onReceived(work.id);
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : 'Проверка сейчас не выполнилась.');
      })
      .finally(() => setPending(false));
  };

  return (
    <form className={styles.section__form} onSubmit={submit}>
      <p className={styles.section__meta}>Загрузите свою работу: текст, фото страницы или оба варианта. Backend отправит её в модель, замечания появятся в комментарии проверки.</p>
      <label className={styles.section__field}>Класс
        <select className={styles.section__input} value={classId} required
          onChange={(event) => { setClassId(event.currentTarget.value); setAssignmentId(''); setError(''); }}>
          <option value="">Выберите класс</option><ClassOptions classes={classes} byId />
        </select>
      </label>
      <label className={styles.section__field}>Задание
        <select className={styles.section__input} value={assignmentId} required onChange={(event) => setAssignmentId(event.currentTarget.value)}>
          <option value="">{current && !available.length ? 'Нет опубликованных заданий' : 'Выберите задание'}</option>
          {available.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>
      <label className={styles.section__field}>Ученик
        <select key={classId} className={styles.section__input} name="student" defaultValue="" required>
          <option value="">{current && !active.length ? 'Сначала добавьте ученика в класс' : 'Выберите ученика'}</option>
          {active.map((student) => <option key={student.id} value={student.id}>{studentName(student)}</option>)}
        </select>
      </label>
      {current && !active.length && <p className={styles.section__meta}>Добавьте ученика в разделе «Классы», чтобы принять его работу.</p>}
      <label className={styles.section__field}>Ответ ученика
        <textarea className={styles.section__input} name="answer" maxLength={5000} rows={3} />
      </label>
      <label className={styles.section__field}>Скан работы
        <input className={styles.section__input} name="scan" type="file" accept="image/jpeg,image/png,image/webp" />
      </label>
      {error && <p className={styles.section__error} role="alert">{error}</p>}
      <button className={styles.section__primary} type="submit" disabled={pending}>{pending ? 'Проверяем' : 'Сдать и проверить'}</button>
    </form>
  );
}
