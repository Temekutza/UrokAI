import { memo } from 'react';
import type { DashboardAction } from '../../app/navigation';
import type { ReviewWork } from '../review/types';
import { Attention } from './Attention';
import { ClassOverview } from './ClassOverview';
import { QuickActions } from './QuickActions';
import styles from './Dashboard.module.css';

interface DashboardProps {
  onAction: (action: DashboardAction) => void;
  onClass: (id: string) => void;
  onPending: () => void;
  reviews: readonly ReviewWork[];
}

export const Dashboard = memo(function Dashboard({ onAction, onClass, onPending, reviews }: DashboardProps) {
  return (
    <div className={styles.dashboard}>
      <QuickActions onAction={onAction} />
      <Attention onAction={onAction} onPending={onPending} reviewCount={reviews.length} />
      <ClassOverview onClass={onClass} reviews={reviews} />
    </div>
  );
});
