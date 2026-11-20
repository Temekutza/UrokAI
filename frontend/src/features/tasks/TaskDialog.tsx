import { useEffect, useRef, useState, type MouseEvent, type SyntheticEvent } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { taskTemplates } from './mockTasks';
import { TaskEditor } from './TaskEditor';
import type { TaskAssignment, TaskDraft, TaskStatus, TaskTemplate, TaskRequest } from './types';
import styles from './TasksPage.module.css';

export type TaskDialogState =
  | { type: 'edit'; draft: TaskDraft; id?: string; generated?: boolean }
  | { type: 'menu'; id: string }
  | { type: 'delete'; ids: readonly string[] }
  | { type: 'templates'; request: TaskRequest };

interface Props {
  state: TaskDialogState;
  assignments: readonly TaskAssignment[];
  onClose: () => void;
  onSave: (draft: TaskDraft, id?: string) => void;
  onEdit: (id: string) => void;
  onReceive: (id: string) => void;
  onTemplate: (template: TaskTemplate, request: TaskRequest) => void;
  onDuplicate: (task: TaskAssignment) => void;
  onStatus: (task: TaskAssignment, status: TaskStatus) => void;
  onConfirmDelete: (ids: readonly string[]) => void;
  onDelete: (ids: readonly string[]) => void;
}

export function TaskDialog({
  state, assignments, onClose, onSave, onEdit, onReceive, onTemplate, onDuplicate, onStatus, onConfirmDelete, onDelete,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeControl = useRef<HTMLButtonElement>(null);
  const stayControl = useRef<HTMLButtonElement>(null);
  const [dirty, setDirty] = useState(false);
  const [pendingExit, setPendingExit] = useState<{ receive?: string }>();
  const editing = state.type === 'edit';
  const row = state.type === 'menu' ? assignments.find(({ id }) => id === state.id) : undefined;
  const toDelete = state.type === 'delete' ? assignments.filter(({ id }) => state.ids.includes(id)) : [];
  const title = state.type === 'edit'
    ? state.id ? 'Редактирование задания' : 'Создание задания'
    : state.type === 'menu' ? 'Действия с заданием' : state.type === 'delete' ? 'Удалить задания' : 'Шаблоны заданий';

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog) (dialog.querySelector<HTMLElement>('[data-start]') ?? closeControl.current)?.focus();
  }, [state.type]);
  useEffect(() => { if (pendingExit) stayControl.current?.focus(); }, [pendingExit]);

  const close = () => { ref.current?.close(); onClose(); };
  const receive = (id: string) => { close(); onReceive(id); };
  const exit = (id?: string) => {
    if (dirty) setPendingExit(id ? { receive: id } : {});
    else if (id) receive(id);
    else close();
  };
  const stay = () => {
    setPendingExit(undefined);
    requestAnimationFrame(() => closeControl.current?.focus());
  };
  const cancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    if (pendingExit) stay();
    else exit();
  };
  const backdrop = (event: MouseEvent<HTMLDialogElement>) => { if (!editing && event.target === event.currentTarget) close(); };
  const save = (draft: TaskDraft) => {
    if (state.type !== 'edit') return;
    close();
    onSave(draft, state.id);
  };

  return (
    <dialog ref={ref} className={styles.dialog} data-editor={editing || undefined} aria-labelledby="task-dialog-title"
      onCancel={cancel} onClick={backdrop}>
      <div className={styles.dialog__body} inert={!!pendingExit}>
        <header className={styles.dialog__header}><h2 id="task-dialog-title" tabIndex={-1} data-start={editing || undefined}>{title}</h2>
          <button ref={closeControl} type="button" className={styles.dialog__close} aria-label="Закрыть" onClick={() => exit()}>
            <OutlineIcon name="close" size={24} />
          </button>
        </header>
        {state.type === 'edit' && <TaskEditor key={state.id ?? state.draft.title} draft={state.draft} generated={!!state.generated} onSave={save}
          onDirty={() => setDirty(true)}
          onReceive={state.id && (state.draft.status === 'published' || state.draft.status === 'inProgress') ? () => exit(state.id) : undefined} />}
        {state.type === 'templates' && <div className={styles.dialog__menu}>
          {taskTemplates.map((template) => <button key={template.id} type="button" onClick={() => onTemplate(template, state.request)}>{template.title}</button>)}
        </div>}
        {row && <div className={styles.dialog__menu}>
          <p>{row.title}</p>
          <button type="button" onClick={() => onEdit(row.id)}>Редактировать</button>
          {(row.status === 'published' || row.status === 'inProgress') && <button type="button" onClick={() => receive(row.id)}>Сдать работу (демо)</button>}
          <button type="button" onClick={() => { close(); onDuplicate(row); }}>Дублировать</button>
          {row.status !== 'draft' && <button type="button" onClick={() => {
            close();
            onStatus(row, row.status === 'completed' ? 'draft' : 'completed');
          }}>{row.status === 'completed' ? 'Вернуть в черновики' : 'Завершить задание'}</button>}
          <button type="button" onClick={() => onConfirmDelete([row.id])}>Удалить</button>
        </div>}
        {state.type === 'delete' && <div className={styles.dialog__menu}>
          <p>{toDelete.length === 1 ? 'Задание будет удалено.' : 'Выбранные задания будут удалены.'}</p>
          <ul>{toDelete.map(({ id, title: name }) => <li key={id}>{name}</li>)}</ul>
          <div className={styles.dialog__buttons}>
            <button type="button" onClick={close}>Отмена</button>
            <button type="button" data-danger onClick={() => { close(); onDelete(state.ids); }}>Удалить</button>
          </div>
        </div>}
      </div>
      {pendingExit && <div className={styles.dialog__overlay}>
        <section role="alertdialog" aria-modal="true" aria-labelledby="discard-task-title" aria-describedby="discard-task-description"
          className={styles.dialog__confirmation}>
          <h3 id="discard-task-title">Выйти из редактора?</h3>
          <p id="discard-task-description">Изменения в задании не сохранены.</p>
          <div className={styles.dialog__buttons}>
            <button ref={stayControl} type="button" onClick={stay}>Продолжить редактирование</button>
            <button type="button" data-danger onClick={() => pendingExit.receive ? receive(pendingExit.receive) : close()}>Выйти без сохранения</button>
          </div>
        </section>
      </div>}
    </dialog>
  );
}
