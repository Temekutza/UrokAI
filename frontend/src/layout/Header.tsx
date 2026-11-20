import { memo } from 'react';
import type { Page } from '../app/navigation';
import { useWorkspace } from '../features/sections/workspaceStore';
import styles from './Header.module.css';

const titles: Record<Page, string> = {
  home: 'Доброе утро, Марина',
  materials: 'Материалы',
  tasks: 'Задания',
  review: 'Проверка работ',
  classes: 'Классы',
  assistant: 'ИИ-помощник UrokAI',
  settings: 'Настройки',
  documents: 'Документооборот',
};

export const Header = memo(function Header({ page }: { page: Page }) {
  const { preferences } = useWorkspace();
  const isHome = page === 'home';

  return (
    <header className={isHome ? styles.header_home : styles.header}>
      <div className={styles.header__copy}>
        {isHome && <p className={styles.header__date}>Пт, 20 ноября</p>}
        <h1 className={styles.header__title}>{isHome ? `Доброе утро, ${preferences.name}` : titles[page]}</h1>
      </div>
    </header>
  );
});
