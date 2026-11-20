import { memo } from 'react';
import styles from './app.module.css';

export const LoadingView = memo(function LoadingView() {
  return <p className={styles.app__loading} role="status">Загрузка…</p>;
});
