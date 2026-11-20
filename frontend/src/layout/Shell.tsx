import { memo, useCallback, useRef, type MouseEvent, type ReactNode } from 'react';
import type { UserRole } from '../app/demoAccounts';
import { isTeacherPage } from '../app/getPage';
import type { CabinetPage, DashboardAction } from '../app/navigation';
import { Header } from './Header';
import { IconHeaderActions } from './IconHeaderActions';
import { Sidebar } from './Sidebar';
import styles from './Shell.module.css';

interface ShellProps {
  page: CabinetPage;
  role: UserRole;
  accountName: string;
  familyNotifications: boolean;
  onRole: (role: UserRole) => void;
  reviewCount?: number;
  onNavigate: (page: CabinetPage) => void;
  onAction: (action: DashboardAction) => void;
  children: ReactNode;
}

export const Shell = memo(function Shell({
  page,
  role, accountName, familyNotifications, onRole,
  reviewCount = 0,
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
    <div className={styles.shell} data-page={page} data-role={role}>
      <a className={styles.shell__skip} href="#main-content" onClick={skipNavigation}>
        Перейти к содержимому
      </a>
      <Sidebar key={role} page={page} role={role} reviewCount={reviewCount} onNavigate={onNavigate} />
      <main ref={main} className={styles.shell__main} id="main-content" tabIndex={-1}>
        <div className={styles.shell__account} role="group" aria-label="Действия кабинета">
          <IconHeaderActions page={page} role={role} accountName={accountName} familyNotifications={familyNotifications}
            onRole={onRole} onNavigate={onNavigate} onAction={onAction} />
        </div>
        {role === 'teacher' && isTeacherPage(page) && page !== 'materials' && page !== 'tasks' && page !== 'review' && page !== 'classes' && <Header page={page} />}
        {children}
      </main>
    </div>
  );
});
