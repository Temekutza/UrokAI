import { memo, useCallback } from 'react';
import { SelectField } from '../../shared/SelectField';
import { classSelectOptions } from '../sections/SchoolFields';
import { OutlineIcon } from '../../shared/OutlineIcon';
import type { Classroom } from '../sections/types';
import { pluralWord, studentCount } from './studentData';
import styles from './ClassPage.module.css';

interface Props {
  classes: readonly Classroom[];
  current: Classroom;
  count: number;
  pending: number;
  onClass: (id: string) => void;
  onPending: () => void;
}

export const ClassSummary = memo(function ClassSummary({
  classes, current, count, pending, onClass, onPending,
}: Props) {
  const change = useCallback((value: string) => onClass(value), [onClass]);
  const pendingLabel = pluralWord(pending, 'работа', 'работы', 'работ');

  return (
    <section className={`${styles.panel} ${styles.summary}`} aria-labelledby="class-summary">
      <div className={styles.summary__identity}>
        <h2 id="class-summary">Мой класс</h2>
        {classes.length > 1
          ? <SelectField hideLabel label="Выбрать класс" variant="ghost" size="lg" value={current.id} onChange={change}
            options={classSelectOptions(classes, true)} />
          : <p className={styles.summary__className}>{current.name}</p>}
        <p>{studentCount(count)}</p>
      </div>
      <div className={styles.summary__stats}>
        <div className={styles.stat}>
          <OutlineIcon name="users" size={25} /><div><strong>{count}</strong> {pluralWord(count, 'ученик', 'ученика', 'учеников')}</div>
        </div>
        <button className={styles.stat} type="button" onClick={onPending} aria-label={`${pending} ${pendingLabel} на проверке`}>
          <OutlineIcon name="tasks" size={25} /><div><strong>{pending}</strong> {pendingLabel}<br />на проверке</div>
        </button>
      </div>
    </section>
  );
});
