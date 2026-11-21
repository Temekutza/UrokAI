import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import { studentName } from '../classes/studentData';
import { SelectField } from '../../shared/SelectField';
import { classSelectOptions } from '../sections/SchoolFields';
import { subjects as schoolSubjects, subjectsFor } from '../sections/school';
import { saveWorkspace, useWorkspace } from '../sections/workspaceStore';
import { uploadSubmission } from '../../shared/backend';
import styles from '../sections/sections.module.css';
import { checkCriteria } from './rubric';
import { workFromSubmission } from './storedWork';

const accepted = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const FREE_WORK = '__free__';
const freeCriteria = ['Ответ по существу верен', 'Работа написана грамотно'];

export function ReceiveWorkForm({ taskId, onReceived }: { taskId: string | undefined; onReceived: (id: string) => void }) {
  const { assignments, students, classes, preferences } = useWorkspace();
  const preset = assignments.find((task) => task.id === taskId && (task.status === 'published' || task.status === 'inProgress'));
  const [classId, setClassId] = useState(() => classes.find(({ name }) => name === preset?.className)?.id ?? '');
  const [subject, setSubject] = useState(preset?.subject ?? '');
  const [studentId, setStudentId] = useState('');
  const [assignmentId, setAssignmentId] = useState(preset?.id ?? '');
  const [files, setFiles] = useState<File[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const current = classes.find(({ id }) => id === classId);
  const active = students.filter((student) => student.classId === classId && !student.archived);
  const published = assignments.filter((task) => task.className === current?.name
    && (task.status === 'published' || task.status === 'inProgress'));
  const subjects = current
    ? [...new Set([
      ...subjectsFor(current.name, preferences.subjects).map(({ name }) => name),
      ...published.map((task) => task.subject ?? '').filter(Boolean),
      ...subjectsFor(current.name, schoolSubjects.map(({ name }) => name)).map(({ name }) => name),
    ])]
    : [];
  const available = published.filter((task) => !subject || task.subject === subject);
  const free = assignmentId === FREE_WORK;

  const takeFiles = (list: FileList | File[]) => {
    const next = [...list];
    if (next.some((file) => !accepted.includes(file.type) && !/\.(?:jpe?g|png|webp|pdf)$/iu.test(file.name))) {
      setError('Нужны JPG, PNG, WebP или PDF.');
      return;
    }
    if (next.some((file) => file.size > 20 * 1024 * 1024)) {
      setError('Каждый файл должен быть не больше 20 МБ.');
      return;
    }
    if (files.length + next.length > 8) {
      setError('К одной работе можно прикрепить не больше 8 файлов.');
      return;
    }
    setError('');
    setFiles((currentFiles) => [...currentFiles, ...next]);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const assignment = available.find(({ id }) => id === assignmentId);
    const student = active.find(({ id }) => id === studentId);
    if (!current || !student || !subject || (!assignment && !free)) {
      setError(!current ? 'Выберите класс.' : !subject ? 'Выберите предмет.' : !student ? 'Выберите ученика.' : 'Выберите задание.');
      return;
    }
    if (!files.length) { setError('Прикрепите файл работы.'); return; }
    const body = new FormData();
    for (const file of files) body.append('file', file);
    body.set('student', studentName(student));
    body.set('student_id', student.id);
    body.set('class_name', current.name);
    if (assignment) {
      body.set('assignment_id', assignment.id);
      body.set('title', assignment.title);
      body.set('subject', assignment.subject ?? subject);
      body.set('criteria', JSON.stringify(assignment.criteria?.length ? checkCriteria(assignment.criteria, '') : []));
    } else {
      body.set('assignment_id', `free-${current.id}-${subject}`.slice(0, 80));
      body.set('title', `Без задания · ${subject}`);
      body.set('subject', subject);
      body.set('criteria', JSON.stringify(checkCriteria(freeCriteria, '')));
    }
    setError('');
    setProgress(0);
    uploadSubmission(body, setProgress)
      .then((saved) => {
        const work = workFromSubmission(saved);
        saveWorkspace((workspace) => ({
          ...workspace,
          reviews: [work, ...workspace.reviews.filter(({ id }) => id !== work.id)],
        }));
        onReceived(work.id);
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : 'Работу не удалось сохранить.');
      })
      .finally(() => setProgress(null));
  };

  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (progress === null) takeFiles(event.dataTransfer.files);
  };

  return (
    <form className={styles.section__form} onSubmit={submit}>
      <p className={styles.section__meta}>Файл сохранится на сервере и появится в очереди проверки.</p>
      <SelectField label="Класс" value={classId} required disabled={progress !== null} placeholder="Выберите класс"
        options={classSelectOptions(classes, true)}
        onChange={(value) => { setClassId(value); setSubject(''); setStudentId(''); setAssignmentId(''); setError(''); }} />
      <SelectField key={`subject-${classId}`} label="Предмет" value={subject} required disabled={progress !== null}
        placeholder={current ? 'Выберите предмет' : 'Сначала выберите класс'}
        options={subjects.map((name) => ({ value: name, label: name }))}
        onChange={(value) => { setSubject(value); setAssignmentId(''); setError(''); }} />
      <SelectField key={classId} label="Ученик" value={studentId} required disabled={progress !== null}
        placeholder={current && !active.length ? 'Сначала добавьте ученика в класс' : 'Выберите ученика'}
        options={active.map((student) => ({ value: student.id, label: studentName(student) }))}
        onChange={(value) => { setStudentId(value); setError(''); }} />
      <SelectField key={`task-${classId}-${subject}`} label="Задание" value={assignmentId} required disabled={progress !== null || !subject}
        placeholder={subject ? 'Выберите задание' : 'Сначала выберите предмет'}
        options={[
          ...available.map(({ id, title }) => ({ value: id, label: title })),
          ...(subject ? [{ value: FREE_WORK, label: 'Без задания — проверить по содержанию' }] : []),
        ]}
        onChange={(value) => { setAssignmentId(value); setError(''); }} />
      {subject && !available.length && <p className={styles.section__meta}>По предмету «{subject}» у класса нет опубликованных заданий. Загрузите работу без задания или создайте задание в разделе «Задания».</p>}
      <div className={styles.section__field} onDragOver={(event) => event.preventDefault()} onDrop={drop}>
        <span>Файлы работы</span>
        <input ref={fileInput} type="file" multiple hidden accept="image/jpeg,image/png,image/webp,application/pdf"
          disabled={progress !== null} onChange={(event) => { if (event.currentTarget.files) takeFiles(event.currentTarget.files); event.currentTarget.value = ''; }} />
        <button className={styles.section__secondary} type="button" disabled={progress !== null} onClick={() => fileInput.current?.click()}>Выбрать файлы</button>
        <span className={styles.section__meta}>JPG, PNG, WebP или PDF. До 20 МБ на файл.</span>
      </div>
      {files.length > 0 && <ul className={styles.section__uploadList} aria-label="Выбранные файлы">
        {files.map((file, index) => <li key={`${file.name}-${index}`}>
          <span>{file.name}</span>
          <button className={styles.section__secondary} type="button" disabled={progress !== null} onClick={() => setFiles((currentFiles) => currentFiles.filter((_, item) => item !== index))}>Убрать</button>
        </li>)}
      </ul>}
      {progress !== null && <p role="status">Загрузка {progress}%</p>}
      {error && <p className={styles.section__error} role="alert">{error}</p>}
      <button className={styles.section__primary} type="submit" disabled={progress !== null || !studentId || !subject || !assignmentId || !files.length}>{progress !== null ? 'Загружаем…' : 'Загрузить работу'}</button>
    </form>
  );
}
