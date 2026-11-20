import { memo, useCallback, type ChangeEvent } from 'react';
import styles from './ReviewPage.module.css';

export const ReviewSwitch = memo(function ReviewSwitch({ checked, label, onChange }: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  const toggle = useCallback((event: ChangeEvent<HTMLInputElement>) => onChange(event.currentTarget.checked), [onChange]);
  return (
    <label className={styles.toggle}>
      <input type="checkbox" role="switch" checked={checked} onChange={toggle} />
      <span className={styles.toggle__text}>{label}</span>
    </label>
  );
});
