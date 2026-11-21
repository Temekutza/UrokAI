import { useEffect, useRef, useState, type FormEvent } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { SelectField } from '../../shared/SelectField';
import { VoiceField } from '../../shared/VoiceButton';
import type { ReviewWork } from '../review/types';
import type { TaskAssignment } from '../tasks/types';
import { ImportStudentsForm } from './ImportStudentsForm';
import { cleanStudentName, studentName, validStudentName } from './studentData';
import { StudentAvatar } from './StudentAvatar';
import type { ClassStudent, StudentDetails, StudentName } from './types';
import styles from './ClassPage.module.css';

export type ClassDialogState =
  | { type: 'add' | 'progress' | 'import' }
  | { type: 'details' | 'edit' | 'actions' | 'archive'; id: string };

interface Props {
  state: ClassDialogState;
  students: readonly ClassStudent[];
  assignments: readonly TaskAssignment[];
  subjects: readonly string[];
  reviews: readonly ReviewWork[];
  className: string;
  onChange: (state: ClassDialogState) => void;
  onClose: () => void;
  onSave: (details: StudentDetails, id?: string) => void;
  onImport: (names: StudentName[]) => string | void;
  onArchive: (id: string, archived: boolean) => void;
  onReview: (id: string) => void;
  onReviewStudent: (studentName: string) => void;
}

const workCompletion = (work: ReviewWork) => {
  const criteria = work.criteria ?? [];
  if (criteria.length) {
    const done = criteria.filter((item) => item.result === 'match' || item.teacherDecision === 'accepted').length;
    return Math.round(done / criteria.length * 100);
  }
  return work.status === 'completed' ? 100 : 0;
};

const titles = {
  add: 'Добавить ученика',
  edit: 'Редактировать данные',
  details: 'Карточка ученика',
  actions: 'Действия с учеником',
  archive: 'Переместить в архив?',
  progress: 'Как считается прогресс',
  import: 'Добавить список учеников',
} satisfies Record<ClassDialogState['type'], string>;

export function ClassDialog({ state, students, assignments, subjects, reviews, className, onChange, onClose, onSave, onImport, onArchive, onReview, onReviewStudent }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const student = 'id' in state ? students.find(({ id }) => id === state.id) : undefined;
  const works = student ? reviews.filter(({ id, studentId }) => studentId === student.id || id === student.reviewId) : [];
  const studentSubjects = [...new Set([...subjects, ...assignments.flatMap(({ subject }) => subject ? [subject] : []),
    ...works.flatMap(({ subject }) => subject ? [subject] : [])])];
  const [subject, setSubject] = useState('');
  useEffect(() => { setSubject(studentSubjects[0] ?? ''); }, [student?.id, studentSubjects[0]]);
  const subjectWorks = works.filter((work) => (work.subject || 'Без предмета') === (subject || studentSubjects[0] || 'Без предмета'));
  const subjectProgress = subjectWorks.length
    ? Math.round(subjectWorks.reduce((sum, work) => sum + workCompletion(work), 0) / subjectWorks.length)
    : 0;
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[data-start]')?.focus();
  }, [state]);

  const close = () => { ref.current?.close(); onClose(); };
  const archive = () => {
    if (!student) return;
    close();
    onArchive(student.id, !student.archived);
    requestAnimationFrame(() => document.getElementById('student-filter')?.focus({ preventScroll: true }));
  };
  const openReview = (id: string) => { close(); onReview(id); };

  return (
    <dialog ref={ref} className={styles.dialog} data-screen={state.type === 'details' || undefined} aria-labelledby="class-dialog-title"
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div className={styles.dialog__body}>
        <header className={styles.dialog__header}>
          <h2 id="class-dialog-title">{titles[state.type]}</h2>
          <button type="button" onClick={close} aria-label="Закрыть окно">×</button>
        </header>
        {state.type === 'import' && <ImportStudentsForm onSave={onImport} />}
        {(state.type === 'add' || (state.type === 'edit' && student)) && <StudentForm key={student?.id ?? 'add'} student={student}
          onCancel={close} onSave={(name) => { close(); onSave(name, student?.id); }} />}
        {state.type === 'details' && student && (
          <>
            <div className={styles.dialog__student}>
              <StudentAvatar firstName={student.firstName} lastName={student.lastName}
                {...(student.photoIndex === undefined ? {} : { photoIndex: student.photoIndex })} />
              <div><strong>{studentName(student)}</strong><p>{className}{student.archived && ' · В архиве'}</p></div>
            </div>
            <button className={styles.dialog__review} type="button" onClick={() => { close(); onReviewStudent(studentName(student)); }}>
              Работы на проверке <b>{student.pending}</b>
            </button>
            <SelectField label="Предмет" value={subject || studentSubjects[0] || ''} onChange={setSubject}
              placeholder="Нет предметов"
              options={(studentSubjects.length ? studentSubjects : ['Без предмета']).map((name) => ({ value: name, label: name }))} />
            <section className={styles.dialog__section}>
              <h3>Работы</h3>
              {subjectWorks.length ? <div className={styles.dialog__list}>
                {subjectWorks.map((work) => <button key={work.id} type="button" onClick={() => openReview(work.id)}>
                  <span><strong>{work.title}</strong><small>Выполнение {workCompletion(work)}%</small></span>
                  <em>{work.grade == null ? 'Нет оценки' : `Оценка ${work.grade}`}</em>
                </button>)}
              </div> : <p>По этому предмету работ пока нет.</p>}
            </section>
            <section className={styles.dialog__section}>
              <h3>Прогресс по предмету</h3>
              <p className={styles.dialog__progress}><progress max={100} value={subjectProgress} /> <b>{subjectProgress}%</b></p>
            </section>
          </>
        )}
        {state.type === 'actions' && student && (
          <>
            <p>{studentName(student)}</p>
            <div className={styles.dialog__list}>
              <button type="button" data-start onClick={() => onChange({ type: 'details', id: student.id })}>Открыть карточку <OutlineIcon name="chevron" size={18} /></button>
              <button type="button" onClick={() => onChange({ type: 'edit', id: student.id })}>Редактировать данные <OutlineIcon name="chevron" size={18} /></button>
              {student.archived ? <button type="button" onClick={archive}>Вернуть в класс <OutlineIcon name="chevron" size={18} /></button>
                : <button type="button" onClick={() => onChange({ type: 'archive', id: student.id })}>Переместить в архив <OutlineIcon name="chevron" size={18} /></button>}
            </div>
          </>
        )}
        {state.type === 'archive' && student && (
          <>
            <p>{studentName(student)} исчезнет из активного списка. Данные сохранятся, ученика можно вернуть через фильтр «В архиве».</p>
            <div className={styles.dialog__buttons}>
              <button type="button" data-start onClick={() => onChange({ type: 'actions', id: student.id })}>Назад</button>
              <button type="button" data-danger onClick={archive}>Переместить в архив</button>
            </div>
          </>
        )}
        {state.type === 'progress' && <p>Прогресс показывает долю выполненных учебных критериев. В столбце «Выполнено» указано количество готовых заданий.</p>}
      </div>
    </dialog>
  );
}

const nameFields = [{ key: 'firstName', label: 'Имя', autocomplete: 'given-name' }, { key: 'lastName', label: 'Фамилия', autocomplete: 'family-name' }] as const;

function StudentForm({ student, onSave, onCancel }: {
  student: ClassStudent | undefined;
  onSave: (details: StudentDetails) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState<StudentName>({ firstName: student?.firstName ?? '', lastName: student?.lastName ?? '' });
  const [errors, setErrors] = useState<Partial<StudentName>>({});
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const clean = { firstName: '', lastName: '' };
    const nextErrors: Partial<StudentName> = {};
    for (const { key } of nameFields) {
      clean[key] = cleanStudentName(name[key]);
      if (!clean[key]) nextErrors[key] = key === 'firstName' ? 'Укажите имя.' : 'Укажите фамилию.';
      else if (!validStudentName(clean[key])) nextErrors[key] = 'Укажите от 1 до 64 букв. Можно использовать пробел, дефис и апостроф.';
    }
    setErrors(nextErrors);
    const invalid = nameFields.find(({ key }) => nextErrors[key]);
    if (invalid) {
      const input = event.currentTarget.elements.namedItem(invalid.key);
      if (input instanceof HTMLInputElement) input.focus();
      return;
    }
    onSave(clean);
  };

  return (
    <form className={styles.dialog__form} onSubmit={submit} noValidate>
      {nameFields.map(({ key, label, autocomplete }, index) => (
        <div className={styles.dialog__field} key={key}>
          <label htmlFor={`student-field-${key}`}>{label}</label>
          <VoiceField>
            <input id={`student-field-${key}`} data-start={index === 0 ? '' : undefined} name={key} value={name[key]} required maxLength={64} autoComplete={autocomplete}
              aria-invalid={errors[key] ? true : undefined} aria-describedby={errors[key] ? `student-error-${key}` : undefined}
              onChange={(event) => {
                const value = event.currentTarget.value;
                setName((current) => ({ ...current, [key]: value }));
                if (errors[key]) setErrors((current) => ({ ...current, [key]: '' }));
              }} />
          </VoiceField>
          {errors[key] && <span id={`student-error-${key}`} role="alert">{errors[key]}</span>}
        </div>
      ))}
      <div className={styles.dialog__buttons}>
        <button type="button" onClick={onCancel}>Отмена</button>
        <button className={styles.primary} type="submit">{student ? 'Сохранить' : 'Добавить'}</button>
      </div>
    </form>
  );
}
