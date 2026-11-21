import { memo } from 'react';
import type { Page } from '../app/navigation';
import { useWorkspace } from '../features/sections/workspaceStore';
import { taskMastheadDate } from '../features/tasks/taskDates';
import styles from './Header.module.css';

const titles: Record<Page, string> = {
  home: 'Доброе утро, а',
  materials: 'Материалы',
  tasks: 'Задания',
  review: 'Проверка работ',
  classes: 'Ученики',
  assistant: 'ИИ-помощник UrokAI',
  documents: 'Документооборот',
};

export const Header = memo(function Header({ page }: { page: Page }) {
  const { preferences } = useWorkspace();
  const isHome = page === 'home';

  return (
    <header className={isHome ? styles.header_home : styles.header}>
      <div className={styles.header__copy}>
        {isHome && <p className={styles.header__date}>{taskMastheadDate}</p>}
        <h1 className={styles.header__title}>{isHome ? `Доброе утро, ${preferences.name}` : titles[page]}</h1>
      </div>
    </header>
  );
});
