import { memo, useCallback, type ReactNode } from 'react';
import { OutlineIcon, type OutlineName } from '../../shared/OutlineIcon';
import { formatTaskDate } from './taskDates';
import { taskLevels, taskTypes, taskStatuses, type TaskAssignment, type TaskStatus } from './types';
import styles from './TasksPage.module.css';

const statusIcons: Record<TaskStatus, OutlineName> = { published: 'check', inProgress: 'clock', draft: 'document', completed: 'check' };

interface RowProps {
  task: TaskAssignment;
  selected: boolean;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
  onMenu: (id: string) => void;
}

const TaskRow = memo(function TaskRow({ task, selected, onToggle, onOpen, onMenu }: RowProps) {
  const toggle = useCallback(() => onToggle(task.id), [onToggle, task.id]);
  const open = useCallback(() => onOpen(task.id), [onOpen, task.id]);
  const menu = useCallback(() => onMenu(task.id), [onMenu, task.id]);
  return (
    <tr data-selected={selected || undefined}>
      <td className={styles.table__check}><input type="checkbox" checked={selected}
        aria-label={`Выбрать ${task.title}`} onChange={toggle} /></td>
      <td><button type="button" className={styles.table__name} onClick={open}>{task.title}</button>
        <small className={styles.table__meta}>{[task.subject, task.type && !task.title.startsWith(taskTypes[task.type]) && taskTypes[task.type], task.level && taskLevels[task.level]].filter(Boolean).join(' · ')}</small></td>
      <td>{task.className || '—'}</td>
      <td>{task.dueDate ? <time dateTime={task.dueDate}>{formatTaskDate(task.dueDate)}</time> : '—'}</td>
      <td><span className={styles.table__status} data-status={task.status}>
        <OutlineIcon name={statusIcons[task.status]} size={18} />{taskStatuses[task.status]}
      </span></td>
      <td className={styles.table__actions}><button type="button" onClick={menu} aria-label={`Действия для ${task.title}`}><span /></button></td>
    </tr>
  );
});

interface Props {
  assignments: readonly TaskAssignment[];
  selected: ReadonlySet<string>;
  children: ReactNode;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
  onMenu: (id: string) => void;
  onClear: () => void;
  onDelete: () => void;
}

export const TaskTable = memo(function TaskTable({ assignments, selected, children, onToggle, onOpen, onMenu, onClear, onDelete }: Props) {
  return (
    <section className={`${styles.panel} ${styles.tablePanel}`} aria-labelledby="my-tasks">
      <header className={styles.tablePanel__header}>
        <h2 id="my-tasks">Мои задания</h2>
      </header>
      {children}
      {selected.size > 0 && (
        <div className={styles.table__selection}>
          <span role="status">Выбрано {selected.size}</span>
          <button type="button" onClick={onClear}>Снять выбор</button>
          <button type="button" onClick={onDelete}>Удалить выбранное</button>
        </div>
      )}
      <table className={styles.table} aria-labelledby="my-tasks">
        <colgroup><col className={styles.table__colCheck} /><col className={styles.table__colName} />
          <col className={styles.table__colClass} /><col className={styles.table__colDate} /><col /><col className={styles.table__colMenu} /></colgroup>
        <thead>
          <tr><th scope="col" aria-label="Выбор задания" /><th scope="col">Название</th><th scope="col">Класс</th>
            <th scope="col">Дата проведения</th><th scope="col">Статус</th><th scope="col" aria-label="Действия" /></tr>
        </thead>
        <tbody>
          {assignments.length > 0 ? assignments.map((task) => (
            <TaskRow key={task.id} task={task} selected={selected.has(task.id)} onToggle={onToggle} onOpen={onOpen} onMenu={onMenu} />
          )) : <tr><td className={styles.table__empty} colSpan={6}>Заданий пока нет.</td></tr>}
        </tbody>
      </table>
    </section>
  );
});
