import { memo } from 'react';
import type { DashboardAction } from '../../app/navigation';
import { OutlineIcon, type OutlineName } from '../../shared/OutlineIcon';
import styles from './QuickActions.module.css';

const quickActions: readonly { action: DashboardAction | 'documents'; title: string; description: string; icon: OutlineName }[] = [
  { action: 'lesson', title: 'Подготовить урок', description: 'План и материалы', icon: 'book' },
  { action: 'assignment', title: 'Подготовить задание', description: 'Домашняя работа, тест, контрольная', icon: 'tasks' },
  { action: 'upload', title: 'Загрузить материалы', description: 'Документы и презентации', icon: 'upload' },
  { action: 'adapt', title: 'Преобразовать материал', description: 'Тест, рабочий лист, адаптация', icon: 'transform' },
  { action: 'documents', title: 'Документооборот', description: 'Планы, отчёты и заявления', icon: 'document' },
];

export const QuickActions = memo(function QuickActions({ onAction, onDocuments }: {
  onAction: (action: DashboardAction) => void;
  onDocuments: () => void;
}) {
  return (
    <section className={styles.actions} aria-label="Быстрые действия">
      {quickActions.map(({ action, title, description, icon }) => (
        <button key={action} type="button" className={action === 'lesson' ? styles.actions__card_primary : styles.actions__card}
          onClick={() => action === 'documents' ? onDocuments() : onAction(action)}>
          <OutlineIcon name={icon} size={24} />
          <span className={styles.actions__title}>{title}</span>
          <span className={styles.actions__description}>{description}</span>
        </button>
      ))}
    </section>
  );
});
