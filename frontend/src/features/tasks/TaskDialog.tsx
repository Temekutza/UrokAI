import { useEffect, useRef, type MouseEvent, type SyntheticEvent } from 'react';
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
  const row = state.type === 'menu' ? assignments.find(({ id }) => id === state.id) : undefined;
  const toDelete = state.type === 'delete' ? assignments.filter(({ id }) => state.ids.includes(id)) : [];
  const title = state.type === 'edit'
    ? state.id ? 'Редактировать задание' : state.generated ? 'Задание с помощью ИИ' : 'Новое задание'
    : state.type === 'menu' ? 'Действия с заданием' : state.type === 'delete' ? 'Удалить задания' : 'Шаблоны заданий';

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog) (dialog.querySelector<HTMLElement>('[data-start]') ?? dialog.querySelector('button'))?.focus();
  }, [state.type]);

  const close = () => { ref.current?.close(); onClose(); };
  const receive = (id: string) => { close(); onReceive(id); };
  const cancel = (event: SyntheticEvent<HTMLDialogElement>) => { event.preventDefault(); close(); };
  const backdrop = (event: MouseEvent<HTMLDialogElement>) => { if (event.target === event.currentTarget) close(); };
  const save = (draft: TaskDraft) => {
    if (state.type !== 'edit') return;
    close();
    onSave(draft, state.id);
  };

  return (
    <dialog ref={ref} className={styles.dialog} aria-labelledby="task-dialog-title" onCancel={cancel} onClick={backdrop}>
      <div className={styles.dialog__body}>
        <header className={styles.dialog__header}><h2 id="task-dialog-title">{title}</h2>
          <button type="button" onClick={close}>Закрыть</button>
        </header>
        {state.type === 'edit' && <TaskEditor key={state.id ?? state.draft.title} draft={state.draft} generated={!!state.generated} onSave={save}
          onReceive={state.id && (state.draft.status === 'published' || state.draft.status === 'inProgress') ? () => { if (state.id) receive(state.id); } : undefined} />}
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
    </dialog>
  );
}
