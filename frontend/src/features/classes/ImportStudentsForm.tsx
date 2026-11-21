import { useState, type FormEvent } from 'react';
import { VoiceField } from '../../shared/VoiceButton';
import { validStudentName, cleanStudentName } from './studentData';
import type { StudentName } from './types';
import styles from './ClassPage.module.css';

export function ImportStudentsForm({ onSave }: { onSave: (names: StudentName[]) => string | void }) {
  const [error, setError] = useState('');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('roster') ?? '');
    const lines = text.trim().split(/\r?\n/u);
    const names: StudentName[] = [];
    for (const [index, line] of lines.entries()) {
      if (!line.trim()) continue;
      const [first = '', last = '', ...extra] = line.split(/[;\t]/u);
      const name = { firstName: cleanStudentName(first), lastName: cleanStudentName(last) };
      if (extra.length || !validStudentName(name.firstName) || !validStudentName(name.lastName)) {
        setError(`Проверьте строку ${index + 1}. Укажите имя и фамилию через точку с запятой или табуляцию.`);
        return;
      }
      names.push(name);
    }
    if (!names.length || names.length > 100) { setError('Вставьте от 1 до 100 учеников.'); return; }
    setError(onSave(names) ?? '');
  };
  return (
    <form className={styles.dialog__form} onSubmit={submit}>
      <label>Список учеников
        <VoiceField>
          <textarea name="roster" data-start rows={7} maxLength={14000} required aria-describedby="roster-format"
            placeholder={'Анна;Иванова\nАртём;Смирнов'} />
        </VoiceField>
      </label>
      <p id="roster-format">Один ученик на строку. Разделите имя и фамилию точкой с запятой или вставьте две колонки из таблицы.</p>
      {error && <p role="alert">{error}</p>}
      <button className={styles.primary} type="submit">Добавить учеников</button>
    </form>
  );
}
