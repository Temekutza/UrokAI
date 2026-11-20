import { memo, useCallback, useState, type FormEvent } from 'react';
import { saveWorkspace, useWorkspace } from './workspaceStore';
import { ReviewMetricsPanel } from '../review/ReviewMetricsPanel';
import { subjects } from './school';
import styles from './sections.module.css';

export const SettingsPage = memo(function SettingsPage() {
  const { preferences } = useWorkspace();
  const [status, setStatus] = useState('');
  const save = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    if (!name) {
      setStatus('Введите имя.');
      return;
    }
    const assistantHistory = form.has('history');
    saveWorkspace((current) => ({
      ...current,
      preferences: { name, notifications: form.has('notifications'), assistantHistory,
        subjects: subjects.filter(({ name: subject }) => form.getAll('subject').includes(subject)).map(({ name: subject }) => subject) },
      assistantPrompt: assistantHistory ? current.assistantPrompt : '',
    }));
    setStatus('Настройки сохранены до перезагрузки.');
  }, []);
  return (
    <section className={styles.section__card}>
      <header className={styles.section__heading}><h2>Профиль и уведомления</h2></header>
      <form className={styles.section__form} onSubmit={save}>
        <label className={styles.section__field}>
          Имя профиля
          <input className={styles.section__input} name="name" defaultValue={preferences.name} maxLength={50} required />
        </label>
        <label className={styles.section__check}>
          <input type="checkbox" name="notifications" defaultChecked={preferences.notifications} />
          Показывать уведомления о работах
        </label>
        <label className={styles.section__check}>
          <input type="checkbox" name="history" defaultChecked={preferences.assistantHistory} />
          Запоминать последний запрос к помощнику
        </label>
        <fieldset className={styles.section__subjects}>
          <legend>Предметы учителя</legend>
          {subjects.map(({ name }) => <label className={styles.section__check} key={name}>
            <input type="checkbox" name="subject" value={name} defaultChecked={preferences.subjects.includes(name)} />{name}
          </label>)}
        </fieldset>
        <div className={styles.section__actions}>
          <button className={styles.section__primary} type="submit">Сохранить</button>
          <span className={styles.section__meta} role="status">{status}</span>
        </div>
      </form>
      <ReviewMetricsPanel />
    </section>
  );
});
