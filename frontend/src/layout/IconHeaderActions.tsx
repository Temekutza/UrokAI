import { memo } from 'react';
import { demoTeacher, type UserRole } from '../app/demoAccounts';
import type { CabinetPage, DashboardAction } from '../app/navigation';
import { OutlineIcon } from '../shared/OutlineIcon';
import { Notifications } from './Notifications';
import { RoleSwitcher } from './RoleSwitcher';
import styles from './IconHeaderActions.module.css';

export const IconHeaderActions = memo(function IconHeaderActions({
  page, role, accountName, familyNotifications, onRole, onAction, onNavigate,
}: {
  page: CabinetPage;
  role: UserRole;
  accountName: string;
  familyNotifications: boolean;
  onRole: (role: UserRole) => void;
  onAction: (action: DashboardAction) => void;
  onNavigate: (page: CabinetPage) => void;
}) {
  const initials = accountName.trim().split(/\s+/u).slice(0, 2).map((word) => word[0]).join('').toLocaleUpperCase('ru');

  return (
    <div className={styles.account}>
      {role === 'teacher' && page !== 'home' && <button className={styles.account__icon} type="button" onClick={() => onAction('search')} aria-label="Поиск">
        <OutlineIcon name="search" size={24} />
      </button>}
      {page === 'home' && <RoleSwitcher role={role} onChange={onRole} />}
      <Notifications page={page} role={role} familyEnabled={familyNotifications} onNavigate={onNavigate} onAction={onAction} />
      <button className={styles.account__profile} type="button" aria-label={'Профиль · ' + accountName}
        onClick={() => role === 'teacher' ? onAction('profile') : onNavigate('settings')}>{initials || demoTeacher.name[0]}</button>
    </div>
  );
});

