import { memo, useCallback, useRef, type MouseEvent, type ReactNode } from 'react';
import type { DashboardAction, Page } from '../app/navigation';
import { Header } from './Header';
import { IconHeaderActions } from './IconHeaderActions';
import { Sidebar } from './Sidebar';
import styles from './Shell.module.css';

interface ShellProps {
  page: Page;
  reviewCount?: number;
  onNavigate: (page: Page) => void;
  onAction: (action: DashboardAction) => void;
  children: ReactNode;
}

export const Shell = memo(function Shell({
  page,
  reviewCount = 18,
  onNavigate,
  onAction,
  children,
}: ShellProps) {
  const main = useRef<HTMLElement>(null);
  const skipNavigation = useCallback((event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    main.current?.focus();
  }, []);

  return (
    <div className={styles.shell} data-page={page}>
      <a className={styles.shell__skip} href="#main-content" onClick={skipNavigation}>
        Перейти к содержимому
      </a>
      <Sidebar page={page} reviewCount={reviewCount} onNavigate={onNavigate} />
      <main ref={main} className={styles.shell__main} id="main-content" tabIndex={-1}>
        <div className={styles.shell__account} role="group" aria-label="Действия кабинета">
          <IconHeaderActions page={page} onAction={onAction} />
        </div>
        {page !== 'materials' && page !== 'tasks' && page !== 'review' && page !== 'classes' && <Header page={page} />}
        {children}
      </main>
    </div>
  );
});
