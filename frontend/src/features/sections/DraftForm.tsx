import { useRef, useState, type FormEvent } from 'react';
import type { Page } from '../../app/navigation';
import { createId } from '../../shared/createId';
import { putLessonMaterial } from '../materials/catalog';
import { commitMaterialCatalog } from '../materials/catalogStorage';
import { drafts, type DraftAction } from './demoContent';
import { SchoolFields } from './SchoolFields';
import type { Plan } from './types';
import { saveWorkspace, useWorkspace } from './workspaceStore';
import styles from './sections.module.css';

export function DraftForm({ action, itemId, onDone, onReminder }: {
  action: DraftAction;
  itemId: string | undefined;
  onDone: (page: Page) => void;
  onReminder: () => void;
}) {
  const { plans } = useWorkspace();
  const draft = drafts[action];
  const priorId = action === 'reminder' && itemId ? itemId : 'id' in draft ? draft.id : undefined;
  const prior = priorId ? plans.find(({ id, kind }) => id === priorId && kind === draft.kind) : undefined;
  const [className, setClassName] = useState(prior?.className ?? '');
  const [subject, setSubject] = useState(prior?.subject ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const reminder = draft.kind === 'reminder';

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending.current) return;
    const data = new FormData(event.currentTarget);
    const title = String(data.get('title') ?? '').trim();
    if (!title) { setError('Введите название.'); return; }
    const plan: Plan = {
      id: prior?.id ?? createId(), kind: draft.kind, title, className, subject,
      description: String(data.get('description') ?? '').trim(),
      done: reminder && data.has('done'),
      ...(reminder ? { remindAt: String(data.get('remindAt') ?? '') } : {}),
    };
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      if (plan.kind === 'lesson') await commitMaterialCatalog((catalog) => putLessonMaterial(catalog, plan, Date.now()));
      saveWorkspace((current) => ({
      ...current,
      plans: prior ? current.plans.map((item) => item.id === plan.id ? plan : item) : [...current.plans, plan],
      }));
      if (reminder) onReminder(); else onDone('materials');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить черновик.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  };

  return (
    <form className={styles.section__form} onSubmit={submit}>
      <label className={styles.section__field}>Название
        <input className={styles.section__input} name="title" defaultValue={prior?.title} maxLength={100} required />
      </label>
      {!reminder && <div className={styles.section__school}>
        <SchoolFields className={className} subject={subject} onClass={setClassName} onSubject={setSubject} required />
      </div>}
      <label className={styles.section__field}>{reminder ? 'Описание' : 'План урока'}
        <textarea className={styles.section__input} name="description" rows={4} defaultValue={prior?.description} maxLength={4000} />
      </label>
      {reminder && <>
        <label className={styles.section__field}>Дата напоминания
          <input className={styles.section__input} type="date" name="remindAt" defaultValue={prior?.remindAt} />
        </label>
        {prior && <label className={styles.section__check}><input type="checkbox" name="done" defaultChecked={prior.done} /> Выполнено</label>}
      </> }
      {error && <p className={styles.section__error} role="alert">{error}</p>}
      <button className={styles.section__primary} type="submit" disabled={saving}>{saving ? 'Сохраняем…' : reminder ? 'Сохранить' : 'Сохранить черновик'}</button>
    </form>
  );
}
