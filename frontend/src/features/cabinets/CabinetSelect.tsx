import type { ReactNode } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import styles from './Cabinet.module.css';

export function CabinetSelect({ label, value, onChange, children, visibleLabel = false }: {
  label: string; value: string; onChange: (value: string) => void; children: ReactNode; visibleLabel?: boolean;
}) {
  return <label className={styles.select}>
    {visibleLabel && <span>{label}</span>}
    <span className={styles.select__control}>
      <select aria-label={label} value={value} onChange={(event) => onChange(event.currentTarget.value)}>{children}</select>
      <OutlineIcon name="down" size={16} />
    </span>
  </label>;
}

