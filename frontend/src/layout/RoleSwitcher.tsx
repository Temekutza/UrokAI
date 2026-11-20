import { demoRoles, roleLabels, type UserRole } from '../app/demoAccounts';
import { OutlineIcon } from '../shared/OutlineIcon';
import styles from './IconHeaderActions.module.css';

export function RoleSwitcher({ role, onChange }: { role: UserRole; onChange: (role: UserRole) => void }) {
  return <label className={styles.account__role}>
    <span>Роль:</span>
    <select aria-label="Роль" title="Переключение демонстрационных ролей" value={role} onChange={(event) => {
      const next = demoRoles.find((item) => item === event.currentTarget.value);
      if (next) onChange(next);
    }}>
      {demoRoles.map((item) => <option key={item} value={item}>{roleLabels[item]}</option>)}
    </select>
    <OutlineIcon name="down" size={14} />
  </label>;
}

