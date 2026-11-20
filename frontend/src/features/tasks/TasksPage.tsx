import { memo, useCallback, useMemo, useState } from 'react';
import { createId } from '../../shared/createId';
import { ClassOptions } from '../sections/SchoolFields';
import { saveWorkspace, useWorkspace } from '../sections/workspaceStore';
import { requestAssistant } from '../../shared/backend';
import { draftFromRequest, draftFromTemplate } from './createTaskDraft';
import { TaskBuilder } from './TaskBuilder';
import { TaskDialog, type TaskDialogState } from './TaskDialog';
import { TaskMasthead } from './TaskMasthead';
import { TaskTable } from './TaskTable';
import { upcomingTasks } from './taskDates';
import { defaultCriteria, taskLevels, taskTypes, type TaskAssignment, type TaskDraft, type TaskStatus, type TaskTemplate, type TaskRequest } from './types';
import styles from './TasksPage.module.css';

interface DeletedTask {
  position: number;
  task: TaskAssignment;
}

interface Feedback {
  text: string;
  deleted?: DeletedTask[];
}

export const TasksPage = memo(function TasksPage({ initialClass, initialDraft, onReceive }: {
  initialClass: string;
  initialDraft: TaskDraft | undefined;
  onReceive: (id: string) => void;
}) {
  const { assignments, classes, preferences } = useWorkspace();
  const [upcoming, setUpcoming] = useState(Boolean(initialClass));
  const [className, setClassName] = useState(initialClass);
  const [subject, setSubject] = useState('');
  const [dialog, setDialog] = useState<TaskDialogState | null>(() => initialDraft ? { type: 'edit', draft: initialDraft } : null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [feedback, setFeedback] = useState<Feedback>();
  const visible = useMemo(() => (upcoming ? upcomingTasks(assignments) : assignments)
    .filter((task) => (!className || task.className === className) && (!subject || task.subject === subject)),
  [assignments, className, subject, upcoming]);
  const subjects = [...new Set([...preferences.subjects, ...assignments.flatMap((task) => task.subject ? [task.subject] : [])])];

  const close = useCallback(() => setDialog(null), []);
  const clear = useCallback(() => setSelected(new Set()), []);
  const dismiss = useCallback(() => setFeedback(undefined), []);
  const openTemplates = useCallback((request: TaskRequest) => setDialog({ type: 'templates', request }), []);
  const generate = useCallback((request: TaskRequest) => {
    setFeedback({ text: 'ИИ готовит задание. Это может занять до минуты.' });
    const prompt = `Составь ${taskTypes[request.type].toLowerCase()} для класса ${request.className || 'без указания'}, предмет «${request.subject || 'не указан'}», тема «${request.topic}», уровень «${taskLevels[request.level]}». Дай 5–7 вопросов, которые ученик может выполнить.`;
    requestAssistant(prompt, 'ollama')
      .then((result) => {
        const draft = draftFromRequest(request);
        const body = result.items.map((item, index) => `${index + 1}. ${item}`).join('\n');
        setDialog({
          type: 'edit',
          draft: { ...draft, title: result.title || draft.title, description: `Тема «${request.topic}».\n\n${body}` },
          generated: true,
        });
        setFeedback({ text: 'Задание составлено моделью. Его можно поправить и сохранить.' });
      })
      .catch((error: unknown) => {
        setDialog({ type: 'edit', draft: draftFromRequest(request), generated: true });
        setFeedback({ text: error instanceof Error ? `${error.message} Показан черновик по шаблону.` : 'Модель не ответила. Показан черновик по шаблону.' });
      });
  }, []);
  const openTemplate = useCallback((template: TaskTemplate, request: TaskRequest) => {
    setDialog({ type: 'edit', draft: draftFromTemplate(template, request) });
  }, []);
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

  const save = useCallback((draft: TaskDraft, id?: string) => {
    const task = { ...draft, id: id ?? createId() };
    saveWorkspace((current) => ({
      ...current,
      assignments: id ? current.assignments.map((entry) => entry.id === id ? task : entry) : [task, ...current.assignments],
      plans: id ? current.plans.map((entry) => entry.id === id ? { ...entry,
        title: draft.title, description: draft.description, className: draft.className, done: draft.status === 'completed',
      } : entry) : current.plans,
    }));
    setFeedback({ text: draft.status === 'published' ? 'Задание опубликовано в деморежиме'
      : draft.status === 'draft' ? 'Черновик сохранён' : 'Изменения сохранены' });
  }, []);
  const duplicate = useCallback((task: TaskAssignment) => {
    save({ ...task, title: `Копия — ${task.title}`.slice(0, 100), status: 'draft' });
  }, [save]);
  const updateStatus = useCallback((task: TaskAssignment, status: TaskStatus) => save({ ...task, status }, task.id), [save]);
  const remove = useCallback((ids: readonly string[]) => {
    const deleted = assignments.flatMap((task, position) => ids.includes(task.id) ? [{ task, position }] : []);
    saveWorkspace((current) => ({ ...current, assignments: current.assignments.filter(({ id }) => !ids.includes(id)) }));
    clear();
    setFeedback({ text: deleted.length === 1 ? 'Задание удалено' : 'Задания удалены', deleted });
  }, [assignments, clear]);
  const undo = useCallback(() => {
    if (!feedback?.deleted) return;
    const { deleted } = feedback;
    saveWorkspace((current) => {
      const items = [...current.assignments];
      for (const { task, position } of deleted) {
        if (!items.some(({ id }) => id === task.id)) items.splice(position, 0, task);
      }
      return { ...current, assignments: items };
    });
    setFeedback({ text: 'Задания восстановлены' });
  }, [feedback]);

  return (
    <div className={styles.tasks}>
      <TaskMasthead />
      <TaskBuilder onGenerate={generate} onTemplates={openTemplates} initialClass={initialClass} />
      <TaskTable assignments={visible} selected={selected} onToggle={toggle} onOpen={openTask}
        onMenu={openMenu} onClear={clear} onDelete={confirmBulk}>
        <div className={styles.tablePanel__filters}>
          <div role="group" aria-label="Список заданий">
            <button type="button" aria-pressed={!upcoming} onClick={() => { setUpcoming(false); clear(); }}>Все задания</button>
            <button type="button" aria-pressed={upcoming} onClick={() => { setUpcoming(true); clear(); }}>Запланированные</button>
          </div>
          <label>Класс <select value={className} onChange={(event) => { setClassName(event.currentTarget.value); clear(); }}>
            <option value="">Все классы</option><ClassOptions classes={classes} />
          </select></label>
          <label>Предмет <select value={subject} onChange={(event) => { setSubject(event.currentTarget.value); clear(); }}>
            <option value="">Все предметы</option>{subjects.sort((a, b) => a.localeCompare(b, 'ru')).map((name) => <option key={name}>{name}</option>)}
          </select></label>
        </div>
      </TaskTable>
      {feedback && <div className={styles.feedback}>
        <span role="status">{feedback.text}</span>
        {feedback.deleted && <button type="button" onClick={undo}>Отменить</button>}
        <button type="button" onClick={dismiss}>Закрыть</button>
      </div>}
      {dialog && <TaskDialog state={dialog} assignments={assignments} onClose={close} onSave={save}
        onEdit={openTask} onReceive={onReceive} onTemplate={openTemplate} onDuplicate={duplicate} onStatus={updateStatus}
        onConfirmDelete={confirmDelete} onDelete={remove} />}
    </div>
  );
});
