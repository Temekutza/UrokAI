import { memo, useCallback } from 'react';
import type { DashboardAction } from '../../app/navigation';
import { workCount } from './workCount';
import styles from './Attention.module.css';
import cardStyles from './Dashboard.module.css';

interface AttentionItem {
  action: 'review' | DashboardAction;
  title: string;
  description: string;
}

const attentionItems: readonly AttentionItem[] = [
  { action: 'resume-lesson', title: 'Продолжить урок «Климат России»', description: '7Б · Черновик' },
];

interface AttentionRowProps extends AttentionItem {
  onSelect: (action: AttentionItem['action']) => void;
}

const AttentionRow = memo(function AttentionRow({
  action,
  title,
  description,
  onSelect,
}: AttentionRowProps) {
  const select = useCallback(() => onSelect(action), [action, onSelect]);
  const isReview = action === 'review';

  return (
    <li className={isReview ? styles.attention__item_review : styles.attention__item}>
      <button type="button" className={styles.attention__row} onClick={select}>
        <span className={styles.attention__summary}>
          <span className={styles.attention__title}>{title}</span>
          <span className={styles.attention__description}>{description}</span>
        </span>
        {isReview && <span className={styles.attention__cta}>Проверить</span>}
      </button>
    </li>
  );
});

interface AttentionProps {
  onAction: (action: DashboardAction) => void;
  reviewCount: number;
  onPending: () => void;
}

export const Attention = memo(function Attention({
  onAction,
  reviewCount,
  onPending,
}: AttentionProps) {
  const select = useCallback((action: AttentionItem['action']) => {
    if (action === 'review') {
      onPending();
      return;
    }

    onAction(action);
  }, [onAction, onPending]);

  const verb = reviewCount % 10 === 1 && reviewCount % 100 !== 11 ? 'ожидает' : 'ожидают';

  return (
    <section className={`${cardStyles.panel} ${styles.attention}`} aria-labelledby="attention-heading">
      <header className={cardStyles.panel__header}>
        <h2 id="attention-heading" className={cardStyles.panel__heading}>
          Требуют внимания
          <span className={styles.attention__badge}>{attentionItems.length + Number(reviewCount > 0)}</span>
        </h2>
      </header>
      <ul className={styles.attention__items}>
        {reviewCount > 0 && (
          <AttentionRow
            action="review"
            title="Работы, ожидающие проверки"
            description={`${workCount(reviewCount)} ${verb} проверки`}
            onSelect={select}
          />
        )}
        {attentionItems.map((item) => (
          <AttentionRow key={item.action} {...item} onSelect={select} />
        ))}
      </ul>
    </section>
  );
});
