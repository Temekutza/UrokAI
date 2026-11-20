import { memo } from 'react';
import type { DashboardAction, Page } from '../../app/navigation';
import type { ReviewWork } from '../review/types';
import { Attention } from './Attention';
import { ClassOverview } from './ClassOverview';
import { QuickActions } from './QuickActions';
import styles from './Dashboard.module.css';

interface DashboardProps {
  onNavigate: (page: Page) => void;
  onAction: (action: DashboardAction) => void;
  onClass: (id: string) => void;
  onPending: () => void;
  reviews: readonly ReviewWork[];
}

export const Dashboard = memo(function Dashboard({ onNavigate, onAction, onClass, onPending, reviews }: DashboardProps) {
  return (
    <div className={styles.dashboard}>
      <QuickActions onAction={onAction} onDocuments={() => onNavigate('documents')} />
      <Attention onAction={onAction} onPending={onPending} reviewCount={reviews.length} />
      <ClassOverview onClass={onClass} reviews={reviews} />
    </div>
  );
});
