import { memo } from 'react';
import { taskMastheadDate } from './taskDates';
import styles from './TasksPage.module.css';

export const TaskMasthead = memo(function TaskMasthead() {
  return (
    <header className={styles.masthead}>
      <div className={styles.masthead__copy}>
        <p className={styles.masthead__date}>{taskMastheadDate}</p>
        <h1>Задания</h1>
        <p className={styles.masthead__description}>Создавайте, управляйте и отслеживайте задания для классов</p>
      </div>
    </header>
  );
});
