import { memo, useCallback, type ChangeEvent } from 'react';
import { ClassOptions } from '../sections/SchoolFields';
import { OutlineIcon } from '../../shared/OutlineIcon';
import type { Classroom } from '../sections/types';
import { pluralWord, studentCount } from './studentData';
import styles from './ClassPage.module.css';

interface Props {
  classes: readonly Classroom[];
  current: Classroom;
  count: number;
  pending: number;
  newTasks: number;
  attendance: number | null;
  onClass: (id: string) => void;
  onAddClass: () => void;
  onAddStudent: () => void;
  onPending: () => void;
  onAssignments: () => void;
}

const createClassValue = '__create_class';

export const ClassSummary = memo(function ClassSummary({
  classes, current, count, pending, newTasks, attendance, onClass, onAddClass, onAddStudent, onPending, onAssignments,
}: Props) {
  const change = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    if (event.currentTarget.value === createClassValue) {
      event.currentTarget.value = current.id;
      onAddClass();
    } else onClass(event.currentTarget.value);
  }, [current.id, onAddClass, onClass]);
  const pendingLabel = pluralWord(pending, 'работа', 'работы', 'работ');
  const newLabel = pluralWord(newTasks, 'запланированное', 'запланированных', 'запланированных');
  const assignmentLabel = pluralWord(newTasks, 'задание', 'задания', 'заданий');

  return (
    <section className={`${styles.panel} ${styles.summary}`} aria-labelledby="class-summary">
      <div className={styles.summary__identity}>
        <h2 id="class-summary">Мой класс</h2>
        <label className={styles.summary__select}>
          <select aria-label="Выбрать класс" value={current.id} onChange={change}>
            <ClassOptions classes={classes} byId />
            <option value={createClassValue}>Добавить класс…</option>
          </select>
          <OutlineIcon name="down" size={18} />
        </label>
        <p>{studentCount(count)}</p>
      </div>
      <div className={styles.summary__stats}>
        <div className={styles.stat}>
          <OutlineIcon name="users" size={25} /><div><strong>{count}</strong> {pluralWord(count, 'ученик', 'ученика', 'учеников')}</div>
        </div>
        <button className={styles.stat} type="button" onClick={onPending} aria-label={`${pending} ${pendingLabel} на проверке`}>
          <OutlineIcon name="tasks" size={25} /><div><strong>{pending}</strong> {pendingLabel}<br />на проверке</div>
        </button>
        <button className={styles.stat} type="button" data-tone="mint" onClick={onAssignments}
          aria-label={`${newTasks} ${newLabel} ${assignmentLabel}`}>
          <OutlineIcon name="file" size={25} /><div>Запланировано<br /><strong>{newTasks}</strong> {assignmentLabel}</div>
        </button>
        <div className={styles.stat} data-tone="sage">
          <OutlineIcon name="chart" size={25} /><div>Посещаемость<br /><strong>{attendance === null ? '—' : `${attendance}%`}</strong></div>
        </div>
      </div>
      <button className={styles.primary} type="button" onClick={onAddStudent}>Добавить ученика</button>
    </section>
  );
});
