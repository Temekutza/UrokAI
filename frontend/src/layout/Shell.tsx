import { memo, useCallback, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import type { UserRole } from '../app/demoAccounts';
import { isTeacherPage } from '../app/getPage';
import type { CabinetPage } from '../app/navigation';
import { Header } from './Header';
import { IconHeaderActions } from './IconHeaderActions';
import { MobileNav } from './MobileNav';
import { Sidebar } from './Sidebar';
import styles from './Shell.module.css';

interface ShellProps {
  page: CabinetPage;
  role: UserRole;
  accountId: string;
  accountName: string;
  reviewCount?: number;
  onNavigate: (page: CabinetPage) => void;
  onLogout: () => void;
  children: ReactNode;
}

export const Shell = memo(function Shell({
  page,
  role, accountId, accountName,
  reviewCount = 0,
  onNavigate,
  onLogout,
  children,
}: ShellProps) {
  const main = useRef<HTMLElement>(null);
  const [profileRequest, setProfileRequest] = useState(0);
  const openProfile = useCallback(() => setProfileRequest((value) => value + 1), []);
  const skipNavigation = useCallback((event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    main.current?.focus();
  }, []);

  return (
    <div className={styles.shell} data-page={page} data-role={role}>
      <a className={styles.shell__skip} href="#main-content" onClick={skipNavigation}>
        Перейти к содержимому
      </a>
      <Sidebar key={role} page={page} role={role} reviewCount={reviewCount} onNavigate={onNavigate} onLogout={onLogout} />
      <main ref={main} className={styles.shell__main} id="main-content" tabIndex={-1}>
        <div className={styles.shell__account} role="group" aria-label="Действия кабинета">
          <IconHeaderActions accountId={accountId} accountName={accountName} profileRequest={profileRequest} />
        </div>
        {role === 'teacher' && isTeacherPage(page) && page !== 'home' && page !== 'materials' && page !== 'tasks' && page !== 'review' && page !== 'classes' && <Header page={page} />}
        {children}
      </main>
      <MobileNav page={page} role={role} reviewCount={reviewCount} onNavigate={onNavigate} onProfile={openProfile} onLogout={onLogout} />
    </div>
  );
});
