import { useEffect, useId, useRef, useState } from 'react';
import type { UserRole } from '../app/demoAccounts';
import type { CabinetPage, DashboardAction } from '../app/navigation';
import { workCount } from '../features/dashboard/workCount';
import { useWorkspace } from '../features/sections/workspaceStore';
import { formatTaskDate } from '../features/tasks/taskDates';
import { OutlineIcon } from '../shared/OutlineIcon';
import styles from './Notifications.module.css';

const reviewTime = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' });

const familyItems = [
  { page: 'grades', title: 'Оценки', detail: 'Журнал оценок за четверть', icon: 'graduation' },
  { page: 'attendance', title: 'Посещаемость', detail: 'Дни посещения и пропуски', icon: 'calendar' },
] as const;

export function Notifications({ page, role, familyEnabled, onNavigate, onAction }: {
  page: CabinetPage;
  role: UserRole;
  familyEnabled: boolean;
  onNavigate: (page: CabinetPage) => void;
  onAction: (action: DashboardAction, itemId?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const { plans, preferences, reviews } = useWorkspace();
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const teacher = role === 'teacher';
  const pending = teacher && preferences.notifications ? reviews.filter(({ status }) => status === 'pending') : [];
  const reminders = teacher ? plans.filter(({ kind }) => kind === 'reminder') : [];
  const count = teacher ? Number(pending.length > 0) + reminders.filter(({ done }) => !done).length : familyEnabled ? familyItems.length : 0;
  const className = pending[0]?.className;
  const reviewDetail = [pending.every((work) => work.className === className) && className, workCount(pending.length)]
    .filter(Boolean).join(' · ');
  const latestReview = pending.reduce((latest, { receivedAt }) => Math.max(latest, Date.parse(receivedAt ?? '') || 0), 0);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  useEffect(() => { setOpen(false); }, [page, role]);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', dismissOutside, true);
    document.addEventListener('focusin', dismissOutside);
    document.addEventListener('keydown', dismissOnEscape, true);
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true);
      document.removeEventListener('focusin', dismissOutside);
      document.removeEventListener('keydown', dismissOnEscape, true);
    };
  }, [open]);

  const select = (action: DashboardAction, itemId?: string) => {
    close();
    onAction(action, itemId);
  };

  return (
    <div ref={root} className={styles.notifications}>
      <button ref={trigger} type="button" className={styles.notifications__trigger}
        aria-label={count ? `Уведомления: ${count}` : 'Уведомления'} aria-expanded={open} aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}>
        <OutlineIcon name="bell" size={26} />
        {count > 0 && <span className={styles.notifications__badge} aria-hidden="true">{count > 99 ? '99+' : count}</span>}
      </button>
      <section id={panelId} hidden={!open} aria-labelledby={`${panelId}-title`} className={styles.notifications__panel}>
        <header className={styles.notifications__header}>
          <h2 id={`${panelId}-title`}>Уведомления</h2>
          <div className={styles.notifications__actions}>
            {teacher && <button type="button" aria-label="Добавить напоминание" title="Добавить напоминание" onClick={() => select('add-reminder')}>
              <OutlineIcon name="plus" size={19} />
            </button>}
            <button type="button" aria-label="Скрыть уведомления" title="Скрыть уведомления" onClick={close}>
              <OutlineIcon name="down" size={20} />
            </button>
          </div>
        </header>
        <div className={styles.notifications__body}>
          {!teacher && familyEnabled ? <ul className={styles.notifications__list}>
            {familyItems.map((item) => <li key={item.page}>
              <button type="button" className={styles.notifications__row} onClick={() => { close(); onNavigate(item.page); }}>
                <span className={styles.notifications__icon}><OutlineIcon name={item.icon} size={22} /></span>
                <span className={styles.notifications__copy}><strong>{item.title}</strong><span>{item.detail}</span></span>
              </button>
            </li>)}
          </ul> : pending.length === 0 && reminders.length === 0 ? <p>Пока нет уведомлений.</p> : (
            <ul className={styles.notifications__list}>
              {pending.length > 0 && <li>
                <button type="button" className={styles.notifications__row} onClick={() => select('pending-review')}>
                  <span className={styles.notifications__icon}><OutlineIcon name="tasks" size={22} /></span>
                  <span className={styles.notifications__copy}><strong>Работы на проверке</strong><span>{reviewDetail}</span></span>
                  {latestReview > 0 && <time dateTime={new Date(latestReview).toISOString()}>{reviewTime.format(latestReview)}</time>}
                </button>
              </li>}
              {reminders.map(({ id, title, description, done, remindAt }) => (
                <li key={id}>
                  <button type="button" className={styles.notifications__row} onClick={() => select('reminder', id)}>
                    <span className={styles.notifications__icon}><OutlineIcon name="bell" size={22} /></span>
                    <span className={styles.notifications__copy}>
                      <strong>{title}</strong><span>{done ? 'Выполнено' : description || 'Напоминание'}</span>
                    </span>
                    {remindAt && <time dateTime={remindAt}>{formatTaskDate(remindAt)}</time>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
