import { memo, useCallback } from 'react';
import type { DashboardAction, Page } from '../app/navigation';
import { OutlineIcon } from '../shared/OutlineIcon';
import { Notifications } from './Notifications';
import styles from './IconHeaderActions.module.css';

export const IconHeaderActions = memo(function IconHeaderActions({ page, onAction }: {
  page: Page;
  onAction: (action: DashboardAction) => void;
}) {
  const search = useCallback(() => onAction('search'), [onAction]);
  const profile = useCallback(() => onAction('profile'), [onAction]);

  return (
    <div className={styles.account}>
      {page !== 'home' && <button className={styles.account__icon} type="button" onClick={search} aria-label="Поиск">
        <OutlineIcon name="search" size={24} />
      </button>}
      <Notifications page={page} onAction={onAction} />
      <button className={styles.account__profile} type="button" onClick={profile} aria-label="Профиль Марины">МТ</button>
    </div>
  );
});
