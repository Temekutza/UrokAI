import { memo, useEffect, useId, useRef, useState } from 'react';
import type { UserRole } from '../app/demoAccounts';
import type { CabinetPage } from '../app/navigation';
import { OutlineIcon, type OutlineName } from '../shared/OutlineIcon';
import styles from './MobileNav.module.css';

interface Tab {
  page: CabinetPage;
  label: string;
  icon: OutlineName;
}

const teacherTabs: readonly Tab[] = [
  { page: 'home', label: 'UrokAI', icon: 'home' },
  { page: 'materials', label: 'Материалы', icon: 'folder' },
  { page: 'tasks', label: 'Задания', icon: 'tasks' },
  { page: 'review', label: 'Проверка', icon: 'check' },
];

const studentTabs: readonly Tab[] = [
  { page: 'tasks', label: 'Задания', icon: 'tasks' },
];

interface MobileNavProps {
  page: CabinetPage;
  role: UserRole;
  reviewCount: number;
  onNavigate: (page: CabinetPage) => void;
  onProfile: () => void;
  onLogout: () => void;
}

export const MobileNav = memo(function MobileNav({
  page, role, reviewCount, onNavigate, onProfile, onLogout,
}: MobileNavProps) {
  const [more, setMore] = useState(false);
  const sheetId = useId();
  const firstAction = useRef<HTMLButtonElement>(null);
  const tabs = role === 'teacher' ? teacherTabs : studentTabs;
  const classesCurrent = role === 'teacher' && page === 'classes';

  useEffect(() => { setMore(false); }, [page, role]);
  useEffect(() => {
    if (!more) return;
    firstAction.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMore(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [more]);

  return (
    <nav className={styles.nav} data-role={role} aria-label="Основные разделы">
      {tabs.map((tab) => {
        const current = page === tab.page;
        return (
          <button key={tab.page} type="button" className={current ? styles.nav__tab_current : styles.nav__tab}
            aria-current={current ? 'page' : undefined}
            onClick={() => onNavigate(tab.page)}>
            <OutlineIcon name={tab.icon} size={22} />
            <span>{tab.label}</span>
            {tab.page === 'review' && reviewCount > 0 && <span className={styles.nav__badge}>{reviewCount}</span>}
          </button>
        );
      })}
      <button type="button" className={more || classesCurrent ? styles.nav__tab_current : styles.nav__tab}
        aria-expanded={more} aria-controls={sheetId} onClick={() => setMore((value) => !value)}>
        <OutlineIcon name="grid" size={22} />
        <span>Ещё</span>
      </button>
      {more && (
        <div className={styles.sheet}>
          <button className={styles.sheet__backdrop} type="button" aria-label="Закрыть меню" onClick={() => setMore(false)} />
          <div className={styles.sheet__panel} id={sheetId} role="dialog" aria-modal="true" aria-label="Ещё">
            {role === 'teacher' && (
              <button ref={firstAction} className={styles.sheet__action} type="button" aria-current={classesCurrent ? 'page' : undefined}
                onClick={() => onNavigate('classes')}>
                <OutlineIcon name="users" size={20} />Ученики
              </button>
            )}
            <button ref={role === 'teacher' ? undefined : firstAction} className={styles.sheet__action} type="button"
              onClick={() => { setMore(false); onProfile(); }}>
              <OutlineIcon name="person" size={20} />Профиль
            </button>
            <button className={styles.sheet__action} type="button" onClick={() => { setMore(false); onLogout(); }}>
              <OutlineIcon name="logout" size={20} />Выйти
            </button>
          </div>
        </div>
      )}
    </nav>
  );
});
