import { memo } from 'react';
import styles from './TasksPage.module.css';

export const TaskMasthead = memo(function TaskMasthead() {
  return (
    <header className={styles.masthead}>
      <div className={styles.masthead__copy}>
        <h1>Задания</h1>
        <p className={styles.masthead__description}>Управляйте заданиями, выдавайте их классам и отслеживайте выполнение</p>
      </div>
    </header>
  );
});
