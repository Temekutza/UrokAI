import { memo, useCallback, useState } from 'react';
import type { Page } from '../app/navigation';
import { OutlineIcon, type OutlineName } from '../shared/OutlineIcon';
import styles from './Sidebar.module.css';

interface NavigationItem {
  page: Page;
  label: string;
  icon: OutlineName;
}

const mainLinks: readonly NavigationItem[] = [
  { page: 'home', label: 'Главная', icon: 'home' },
  { page: 'materials', label: 'Материалы', icon: 'folder' },
  { page: 'tasks', label: 'Задания', icon: 'tasks' },
  { page: 'review', label: 'Проверка', icon: 'check' },
  { page: 'classes', label: 'Классы', icon: 'users' },
];

interface SidebarLinkProps extends NavigationItem {
  current: boolean;
  badge?: number | undefined;
  onNavigate: (page: Page) => void;
}

const SidebarLink = memo(function SidebarLink({
  page,
  label,
  icon,
  current,
  badge,
  onNavigate,
}: SidebarLinkProps) {
  const navigate = useCallback(() => onNavigate(page), [onNavigate, page]);

  return (
    <button
      type="button"
      className={current ? styles.sidebar__link_current : styles.sidebar__link}
      aria-current={current ? 'page' : undefined}
      aria-label={badge === undefined ? undefined : `${label}. Работ в очереди — ${badge}`}
      onClick={navigate}
    >
      <OutlineIcon name={icon} size={27} className={styles.sidebar__icon} />
      <span>{label}</span>
      {badge !== undefined && <span className={styles.sidebar__badge}>{badge}</span>}
    </button>
  );
});

interface SidebarProps {
  page: Page;
  reviewCount: number;
  onNavigate: (page: Page) => void;
}

export const Sidebar = memo(function Sidebar({ page, reviewCount, onNavigate }: SidebarProps) {
  const [expanded, setExpanded] = useState(false);
  const navigate = useCallback((next: Page) => { setExpanded(false); onNavigate(next); }, [onNavigate]);
  const navigateHome = useCallback(() => navigate('home'), [navigate]);

  return (
    <aside className={styles.sidebar} data-expanded={expanded || undefined}>
      <button type="button" className={styles.sidebar__brand} onClick={navigateHome}>
        <span className={styles.sidebar__book} aria-hidden="true">
          <span className={styles.sidebar__page} />
          <span className={styles.sidebar__page_right} />
        </span>
        UrokAI
      </button>
      <button className={styles.sidebar__menu} type="button" aria-expanded={expanded}
        aria-controls="main-navigation settings-navigation" onClick={() => setExpanded((value) => !value)}>
        <OutlineIcon name="list" size={21} />Меню
      </button>
      <nav className={styles.sidebar__navigation} id="main-navigation" aria-label="Навигация">
        {mainLinks.map((link) => (
          <SidebarLink
            key={link.page}
            page={link.page}
            label={link.label}
            icon={link.icon}
            current={page === link.page}
            badge={link.page === 'review' ? reviewCount : undefined}
            onNavigate={navigate}
          />
        ))}
      </nav>
      <nav className={styles.sidebar__footer} id="settings-navigation" aria-label="Настройки">
        <SidebarLink
          page="settings"
          label="Настройки"
          icon="settings"
          current={page === 'settings'}
          onNavigate={navigate}
        />
      </nav>
    </aside>
  );
});
