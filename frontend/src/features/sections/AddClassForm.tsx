import { memo, useId, useState, type FormEvent } from 'react';
import { createId } from '../../shared/createId';
import { grades, gradeOf } from './school';
import { saveWorkspace, useWorkspace } from './workspaceStore';
import styles from './sections.module.css';
import formStyles from './AddClassForm.module.css';

export const AddClassForm = memo(function AddClassForm({ onCreated }: { onCreated: (id: string) => void }) {
  const [error, setError] = useState<{ field: 'grade' | 'letter'; message: string } | null>(null);
  const errorId = useId();
  const { classes } = useWorkspace();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const showError = (field: 'grade' | 'letter', message: string) => {
      setError({ field, message });
      form.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
    };
    const grade = grades.find((value) => value === Number(data.get('grade')));
    if (grade === undefined) {
      showError('grade', 'Выберите класс с 1 по 9.');
      return;
    }
    const letter = String(data.get('letter') ?? '').trim().toLocaleUpperCase('ru');
    if (letter && !/^[А-ЯЁ]$/u.test(letter)) {
      showError('letter', 'Укажите одну русскую букву.');
      return;
    }
    const name = letter ? `${grade}${letter}` : `${grade} класс`;
    if (classes.some((group) => gradeOf(group.name) === grade && (letter ? group.name === name : group.name.endsWith(' класс')))) {
      showError('letter', 'Такой класс уже есть.');
      return;
    }
    const group = { id: createId(), name, note: String(data.get('note') ?? '').trim() };
    saveWorkspace((current) => ({ ...current, classes: [...current.classes, group] }));
    onCreated(group.id);
  };
  return (
    <form className={styles.section__form} onSubmit={submit}>
      <div className={formStyles.form__fields}>
        <div className={formStyles.form__row}>
          <label className={styles.section__field}>Параллель
            <select className={styles.section__input} name="grade" defaultValue="" required
              aria-invalid={error?.field === 'grade' || undefined} aria-describedby={error?.field === 'grade' ? errorId : undefined}
              onChange={() => setError(null)}>
              <option value="" disabled>Выберите класс</option>
              {grades.map((grade) => <option key={grade} value={grade}>{grade} класс</option>)}
            </select>
          </label>
          <label className={styles.section__field}>Буква класса
            <input className={styles.section__input} name="letter" maxLength={1} placeholder="Например, Б"
              aria-invalid={error?.field === 'letter' || undefined} aria-describedby={error?.field === 'letter' ? errorId : undefined}
              onChange={() => setError(null)} />
          </label>
        </div>
        {error && <p id={errorId} className={styles.section__error} role="alert">{error.message}</p>}
        <label className={styles.section__field}>
          <span>Заметка <span className={formStyles.form__optional}>· необязательно</span></span>
          <textarea className={styles.section__input} name="note" maxLength={150} rows={2} />
        </label>
      </div>
      <div className={formStyles.form__footer}>
        <button className={`${styles.section__primary} ${formStyles.form__submit}`} type="submit">Добавить класс</button>
      </div>
    </form>
  );
});
