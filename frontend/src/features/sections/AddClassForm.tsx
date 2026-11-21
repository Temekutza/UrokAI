import { memo, useId, useState, type FormEvent } from 'react';
import { createId } from '../../shared/createId';
import { SelectField } from '../../shared/SelectField';
import { VoiceField } from '../../shared/VoiceButton';
import { grades } from './school';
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
      (form.querySelector<HTMLElement>(`[data-field="${field}"]`) ?? form.querySelector<HTMLElement>(`[name="${field}"]`))?.focus();
    };
    const grade = grades.find((value) => value === Number(data.get('grade')));
    if (grade === undefined) {
      showError('grade', 'Выберите класс с 1 по 11.');
      return;
    }
    const letter = String(data.get('letter') ?? '').trim().toLocaleUpperCase('ru');
    if (!/^[А-ЯЁ]$/u.test(letter)) {
      showError('letter', 'Укажите одну русскую букву.');
      return;
    }
    const name = `${grade}${letter}`;
    if (classes.some((group) => group.name === name)) {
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
          <SelectField name="grade" label="Параллель" defaultValue="" required placeholder="Выберите класс"
            invalid={error?.field === 'grade'} {...(error?.field === 'grade' ? { describedBy: errorId } : {})}
            onChange={() => setError(null)}
            options={grades.map((grade) => ({ value: String(grade), label: grade + ' класс' }))} />
          <label className={styles.section__field}>Буква класса
            <VoiceField>
              <input className={styles.section__input} name="letter" maxLength={1} required placeholder="Например, Б"
                aria-invalid={error?.field === 'letter' || undefined} aria-describedby={error?.field === 'letter' ? errorId : undefined}
                onChange={() => setError(null)} />
            </VoiceField>
          </label>
        </div>
        {error && <p id={errorId} className={styles.section__error} role="alert">{error.message}</p>}
        <label className={styles.section__field}>
          <span>Заметка <span className={formStyles.form__optional}>· необязательно</span></span>
          <VoiceField><textarea className={styles.section__input} name="note" maxLength={150} rows={2} /></VoiceField>
        </label>
      </div>
      <div className={formStyles.form__footer}>
        <button className={`${styles.section__primary} ${formStyles.form__submit}`} type="submit">Добавить класс</button>
      </div>
    </form>
  );
});
