import { useState, type FormEvent } from 'react';
import { SchoolFields } from '../sections/SchoolFields';
import { taskLevels, taskTypes, type TaskDraft } from './types';
import styles from './TasksPage.module.css';

export function TaskEditor({ draft, generated, onSave, onReceive }: {
  draft: TaskDraft;
  generated: boolean;
  onSave: (draft: TaskDraft) => void;
  onReceive: (() => void) | undefined;
}) {
  const [className, setClassName] = useState(draft.className);
  const [subject, setSubject] = useState(draft.subject ?? '');
  const [error, setError] = useState('');
  const type = draft.type ?? 'homework';
  const level = draft.level ?? 'basic';

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const dueDate = String(data.get('dueDate') ?? '');
    const criteria = String(data.get('criteria') ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const status = submitter instanceof HTMLButtonElement && submitter.value === 'publish' ? 'published' : draft.status;
    if ((status === 'published' || status === 'inProgress') && (!className || !subject || !dueDate || !criteria.length)) {
      setError('Для публикации укажите класс, предмет, дату проведения и хотя бы один критерий.');
      return;
    }
    onSave({ ...draft, className, subject, dueDate, criteria, status, type, level });
  };
  return (
    <form className={styles.dialog__form} onSubmit={submit}>
      <strong>{draft.title}</strong>
      <p className={styles.dialog__hint}>{taskTypes[type]} · {taskLevels[level]} уровень</p>
      {generated && <p className={styles.dialog__hint}>Демонстрационный вариант. Проверьте содержание и критерии перед публикацией.</p>}
      <div className={styles.dialog__fields}>
        <SchoolFields className={className} subject={subject} onClass={setClassName} onSubject={setSubject} />
      </div>
      <label>Дата проведения<input data-start type="date" name="dueDate" defaultValue={draft.dueDate} /></label>
      <div className={styles.dialog__preview}>
        <strong>Содержание</strong>
        <p>{draft.description || 'Содержание отсутствует.'}</p>
      </div>
      <label>Критерии оценки · по одному на строку
        <small>Для предварительной сверки текста добавьте после критерия знак | и ожидаемую фразу.</small>
        <textarea name="criteria" rows={3} defaultValue={(draft.criteria ?? []).join('\n')} maxLength={1200} />
      </label>
      {error && <p className={styles.dialog__error} role="alert">{error}</p>}
      <div className={styles.dialog__buttons}>
        <button type="submit" value="save">{draft.status === 'draft' ? 'Сохранить черновик' : 'Сохранить изменения'}</button>
        {onReceive && <button type="button" onClick={onReceive}>Сдать работу (демо)</button>}
        {draft.status === 'draft' && <button type="submit" value="publish" data-primary>Опубликовать</button>}
      </div>
    </form>
  );
}
