import { memo, useCallback, useMemo, useState } from 'react';
import { demoTeacher } from '../../app/demoAccounts';
import { deleteAssignment, saveAssignment } from '../../shared/backend';
import { createId } from '../../shared/createId';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { classByGrade } from '../sections/school';
import { readWorkspace, saveWorkspace, useWorkspace } from '../sections/workspaceStore';
import { blankTaskDraft } from './createTaskDraft';
import { TaskDialog, type TaskDialogState } from './TaskDialog';
import { TaskMasthead } from './TaskMasthead';
import { TaskTable } from './TaskTable';
import { formatTaskDate, upcomingTasks } from './taskDates';
import { demoDate } from '../../shared/demoDate';
import { defaultCriteria, type TaskAssignment, type TaskDraft, type TaskStatus, type TaskRequest } from './types';
import styles from './TasksPage.module.css';

interface DeletedTask {
  position: number;
  task: TaskAssignment;
}

interface Feedback {
  text: string;
  deleted?: DeletedTask[];
}

type TaskTab = 'all' | 'active' | 'review' | 'done' | 'drafts';
const tabs: readonly { id: TaskTab; label: string }[] = [
  { id: 'all', label: 'Все задания' },
  { id: 'active', label: 'Активные' },
  { id: 'review', label: 'На проверке' },
  { id: 'done', label: 'Завершённые' },
  { id: 'drafts', label: 'Черновики' },
];
const tabMatches = (tab: TaskTab, status: TaskStatus) => tab === 'all' || (tab === 'active' ? status === 'published' || status === 'inProgress'
  : tab === 'review' ? status === 'inProgress' : tab === 'done' ? status === 'completed' : status === 'draft');
const dayLabel = (dueDate: string) => {
  const days = Math.round((Date.parse(dueDate) - Date.parse(demoDate)) / 86_400_000);
  if (days <= 0) return 'сегодня';
  const mod = days % 10;
  const teen = days % 100 >= 11 && days % 100 <= 14;
  return `${days} ${!teen && mod === 1 ? 'день' : !teen && mod >= 2 && mod <= 4 ? 'дня' : 'дней'}`;
};

export const TasksPage = memo(function TasksPage({ initialClass, initialDraft, onReceive }: {
  initialClass: string;
  initialDraft: TaskDraft | undefined;
  onReceive: (id: string) => void;
}) {
  const focusClass = classByGrade(5).name;
  const { assignments, preferences } = useWorkspace();
  const [tab, setTab] = useState<TaskTab>('all');
  const [className, setClassName] = useState(initialClass);
  const [dateDescending, setDateDescending] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<TaskDialogState | null>(() => initialDraft ? { type: 'edit', draft: initialDraft } : null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [feedback, setFeedback] = useState<Feedback>();
  const visible = useMemo(() => assignments
    .filter((task) => tabMatches(tab, task.status) && (!className || task.className === className))
    .sort((left, right) => (dateDescending ? right.dueDate.localeCompare(left.dueDate) : left.dueDate.localeCompare(right.dueDate))),
  [assignments, className, dateDescending, tab]);
  const classCards = useMemo(() => {
    const names = new Set<string>([focusClass, ...assignments.map((task) => task.className).filter(Boolean)]);
    return [...names].sort((left, right) => left.localeCompare(right, 'ru', { numeric: true })).map((name) => ({
      name,
      issued: assignments.filter((task) => task.className === name && task.status === 'published').length,
      review: assignments.filter((task) => task.className === name && task.status === 'inProgress').length,
    }));
  }, [assignments, focusClass]);
  const deadlines = useMemo(() => upcomingTasks(assignments).slice(0, 4), [assignments]);
  const freshRequest = useCallback((topic = ''): TaskRequest => ({
    topic, className: className || focusClass, subject: preferences.subjects[0] ?? '', type: 'homework', level: 'basic',
  }), [className, focusClass, preferences.subjects]);

  const close = useCallback(() => setDialog(null), []);
  const clear = useCallback(() => setSelected(new Set()), []);
  const dismiss = useCallback(() => setFeedback(undefined), []);
  const openManual = useCallback((request: TaskRequest) => setDialog({ type: 'edit', draft: blankTaskDraft(request) }), []);
  const resetFilters = useCallback(() => { setTab('all'); setClassName(''); clear(); }, [clear]);
  const createTask = useCallback(() => { setMenuOpen(false); openManual(freshRequest()); }, [freshRequest, openManual]);
  const openTask = useCallback((id: string) => {
    const task = assignments.find((entry) => entry.id === id);
    if (task) setDialog({ type: 'edit', draft: { criteria: defaultCriteria, ...task }, id });
  }, [assignments]);
  const openMenu = useCallback((id: string) => setDialog({ type: 'menu', id }), []);
  const confirmDelete = useCallback((ids: readonly string[]) => setDialog({ type: 'delete', ids }), []);
  const confirmBulk = useCallback(() => confirmDelete([...selected]), [confirmDelete, selected]);
  const toggle = useCallback((id: string) => setSelected((items) => {
    const next = new Set(items);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  }), []);

  const remember = useCallback((task: TaskAssignment, id?: string) => {
    saveWorkspace((current) => ({
      ...current,
      assignments: id ? current.assignments.map((entry) => entry.id === id ? task : entry) : [task, ...current.assignments.filter((entry) => entry.id !== task.id)],
    }));
  }, []);
  const save = useCallback((draft: TaskDraft, id?: string) => {
    const taskId = id ?? createId();
    const current = readWorkspace();
    const previous = current.assignments.find((entry) => entry.id === id);
    const classId = current.classes.find(({ name }) => name === draft.className)?.id;
    const task: TaskAssignment = { ...draft, id: taskId, teacherId: previous?.teacherId ?? demoTeacher.id, ...(classId ? { classId } : {}) };
    if (!classId) delete task.classId;
    const stored = { ...task };
    delete stored.references;
    void saveAssignment(stored).then(() => {
      remember(task, id);
      setFeedback({ text: draft.status === 'published' ? 'Задание опубликовано'
        : draft.status === 'draft' ? 'Черновик сохранён' : 'Изменения сохранены' });
    }).catch((reason: unknown) => {
      setFeedback({ text: reason instanceof Error ? reason.message : 'Не удалось сохранить задание.' });
    });
  }, [remember]);
  const duplicate = useCallback((task: TaskAssignment) => {
    save({ ...task, title: `Копия — ${task.title}`.slice(0, 100), status: 'draft' });
  }, [save]);
  const updateStatus = useCallback((task: TaskAssignment, status: TaskStatus) => save({ ...task, status }, task.id), [save]);
  const remove = useCallback((ids: readonly string[]) => {
    const deleted = assignments.flatMap((task, position) => ids.includes(task.id) ? [{ task, position }] : []);
    void Promise.all(ids.map((id) => deleteAssignment(id))).then(() => {
      saveWorkspace((current) => ({ ...current, assignments: current.assignments.filter(({ id }) => !ids.includes(id)) }));
      clear();
      setFeedback({ text: deleted.length === 1 ? 'Задание удалено' : 'Задания удалены', deleted });
    }).catch((reason: unknown) => {
      setFeedback({ text: reason instanceof Error ? reason.message : 'Не удалось удалить задание.' });
    });
  }, [assignments, clear]);
  const undo = useCallback(() => {
    if (!feedback?.deleted) return;
    const { deleted } = feedback;
    void Promise.all(deleted.map(({ task }) => {
      const stored = { ...task };
      delete stored.references;
      return saveAssignment(stored);
    })).then(() => {
      saveWorkspace((current) => {
        const items = [...current.assignments];
        for (const { task, position } of deleted) {
          if (!items.some(({ id }) => id === task.id)) items.splice(position, 0, task);
        }
        return { ...current, assignments: items };
      });
      setFeedback({ text: 'Задания восстановлены' });
    }).catch((reason: unknown) => {
      setFeedback({ text: reason instanceof Error ? reason.message : 'Не удалось восстановить задание.' });
    });
  }, [feedback]);

  return (
    <div className={styles.tasks}>
      <TaskMasthead />
      <div className={styles.commands}>
        <div className={styles.create}>
          <button type="button" className={styles.create__main} onClick={createTask}><OutlineIcon name="plus" size={18} />Создать задание</button>
          <button type="button" className={styles.create__more} aria-label="Другие способы создания" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
            <OutlineIcon name="down" size={16} />
          </button>
          {menuOpen && <div className={styles.create__menu}>
            <button type="button" onClick={createTask}>С нуля</button>
          </div>}
        </div>
        <button type="button" className={styles.command} onClick={() => { setTab('done'); clear(); }}><OutlineIcon name="folder" size={18} />Из архива</button>
      </div>
      <div className={styles.board}>
        <div className={styles.board__main}>
          <div className={styles.tabs} role="tablist" aria-label="Список заданий">
            {tabs.map((item) => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} onClick={() => { setTab(item.id); clear(); }}>{item.label}</button>)}
          </div>
          <TaskTable assignments={visible} selected={selected} onToggle={toggle} onOpen={openTask}
            onMenu={openMenu} onClear={clear} onDelete={confirmBulk} dateDescending={dateDescending}
            onSortDate={() => setDateDescending((value) => !value)}
            filtered={tab !== 'all' || Boolean(className)} onResetFilters={resetFilters}>
            <></>
          </TaskTable>
        </div>
        <aside className={styles.rail} aria-label="Сводка заданий">
          <section className={styles.rail__card}>
            <h2>Быстрые действия</h2>
            <button type="button" onClick={createTask}><OutlineIcon name="send" size={16} />Выдать задание классу<OutlineIcon name="chevron" size={16} /></button>
            <button type="button" onClick={createTask}><OutlineIcon name="calendar" size={16} />Запланировать на дату<OutlineIcon name="chevron" size={16} /></button>
            <button type="button" onClick={() => { setTab('drafts'); clear(); }}><OutlineIcon name="folder" size={16} />Черновики<OutlineIcon name="chevron" size={16} /></button>
          </section>
          <section className={styles.rail__card}>
            <header><h2>Классы</h2><button type="button" onClick={() => { setClassName(''); clear(); }}>Все классы <OutlineIcon name="chevron" size={14} /></button></header>
            <ul>
              {classCards.map((card) => <li key={card.name}>
                <button type="button" aria-pressed={className === card.name} onClick={() => { setClassName(card.name); clear(); }}>
                  <b>{card.name}</b>
                  <span>Выдано: {card.issued}</span>
                  <span>На проверке: {card.review}</span>
                </button>
              </li>)}
            </ul>
          </section>
          <section className={styles.rail__card}>
            <h2>Ближайшие дедлайны</h2>
            {deadlines.length ? <ul className={styles.deadlines}>
              {deadlines.map((task) => <li key={task.id}>
                <button type="button" onClick={() => openTask(task.id)}>
                  <OutlineIcon name="document" size={16} />
                  <span><strong>{task.title}</strong><small>{task.className} · {formatTaskDate(task.dueDate)}</small></span>
                  <em>{dayLabel(task.dueDate)}</em>
                </button>
              </li>)}
            </ul> : <p>Ближайших сроков нет.</p>}
          </section>
        </aside>
      </div>
      {feedback && <div className={styles.feedback}>
        <span role="status">{feedback.text}</span>
        {feedback.deleted && <button type="button" onClick={undo}>Отменить</button>}
        <button type="button" onClick={dismiss}>Закрыть</button>
      </div>}
      {dialog && <TaskDialog state={dialog} assignments={assignments} onClose={close} onSave={save}
        onEdit={openTask} onReceive={onReceive} onTemplate={() => undefined} onDuplicate={duplicate} onStatus={updateStatus}
        onConfirmDelete={confirmDelete} onDelete={remove} />}
    </div>
  );
});
