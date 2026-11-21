import { useState, type FormEvent } from 'react';
import { DateField } from '../../shared/DateField';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { VoiceField } from '../../shared/VoiceButton';
import { downloadAttachment } from '../sections/downloadAttachment';
import { formatTaskDescription, readTaskContent } from './createTaskDraft';
import { taskLines, TaskContentList } from './TaskContentList';
import { TaskSchoolFields } from './TaskSchoolFields';
import { TaskSelect } from './TaskSelect';
import { longTaskDate } from './taskDates';
import { taskLevels, taskTypeOptions, taskTypes, type TaskDraft, type TaskStatus, type TaskType } from './types';
import styles from './TaskEditor.module.css';

type ErrorKey = 'topic' | 'className' | 'subject' | 'dueDate' | 'items' | 'criteria';

const focusIds: Record<ErrorKey, string> = {
  topic: 'editor-topic', className: 'editor-class', subject: 'editor-subject', dueDate: 'editor-date',
  items: 'task-add-item', criteria: 'task-add-criterion',
};

export function TaskEditor({ draft, onSave, onReceive, onDirty }: {
  draft: TaskDraft;
  onSave: (draft: TaskDraft) => void;
  onReceive: (() => void) | undefined;
  onDirty: () => void;
}) {
  const [className, setClassName] = useState(draft.className);
  const [subject, setSubject] = useState(draft.subject ?? '');
  const [topic, setTopic] = useState(draft.topic ?? draft.title);
  const [type, setType] = useState<TaskType>(draft.type ?? 'homework');
  const [dueDate, setDueDate] = useState(draft.dueDate);
  const [initialContent] = useState(() => readTaskContent(draft));
  const [intro, setIntro] = useState(initialContent.intro);
  const [items, setItems] = useState(() => taskLines(initialContent.items));
  const [criteria, setCriteria] = useState(() => taskLines(draft.criteria ?? []));
  const [references] = useState(draft.references ?? []);
  const [attempt, setAttempt] = useState<'draft' | 'save'>();
  const [downloaded, setDownloaded] = useState(false);
  const title = topic.trim();
  const level = draft.level ?? 'basic';
  const itemTexts = items.map(({ text }) => text.trim()).filter(Boolean);
  const criterionTexts = criteria.map(({ text }) => text.trim()).filter(Boolean);
  const final = attempt === 'save';
  const errors = (attempt ? {
    ...(!title && { topic: 'Укажите тему задания.' }),
    ...(final && !className && { className: 'Выберите класс.' }),
    ...(final && !subject && { subject: 'Выберите предмет.' }),
    ...(final && !dueDate && { dueDate: 'Укажите срок сдачи.' }),
    ...(final && !itemTexts.length && { items: 'Добавьте хотя бы одно задание.' }),
    ...(final && !criterionTexts.length && { criteria: 'Добавьте хотя бы один критерий.' }),
  } : {}) satisfies Partial<Record<ErrorKey, string>>;

  const update = <T,>(setter: (value: T) => void) => (value: T) => { setter(value); onDirty(); };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const savingDraft = submitter instanceof HTMLButtonElement && submitter.value === 'draft';
    setAttempt(savingDraft ? 'draft' : 'save');
    const invalid = !title ? 'topic' : savingDraft ? undefined : !className ? 'className' : !subject ? 'subject'
      : !dueDate ? 'dueDate' : !itemTexts.length ? 'items' : !criterionTexts.length ? 'criteria' : undefined;
    if (invalid) {
      document.getElementById(focusIds[invalid])?.focus();
      return;
    }

    const status: TaskStatus = savingDraft ? 'draft' : draft.status === 'draft' ? 'published' : draft.status;
    onSave({
      ...draft,
      title: title === draft.topic ? draft.title : title,
      topic: title, className, subject, type, level, dueDate, status, references, items: itemTexts, instructions: intro.trim(),
      description: formatTaskDescription(itemTexts, intro.trim(), type), criteria: criterionTexts,
    });
  };

  const download = () => {
    const data = [title || 'Задание', [className, subject, taskTypes[type], taskLevels[level] + ' уровень'].filter(Boolean).join(' · '),
      dueDate && 'Сдать до ' + longTaskDate(dueDate), formatTaskDescription(itemTexts, intro.trim(), type),
      criterionTexts.length && 'Критерии оценивания\n' + criterionTexts.map((line) => '• ' + line).join('\n'),
      references.length && 'Материалы\n' + references.map(({ title: name }) => '• ' + name).join('\n')].filter(Boolean).join('\n\n');
    const filename = (title || 'Задание').replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '_').slice(0, 90) + '.txt';
    downloadAttachment(new File([data], filename, { type: 'text/plain;charset=utf-8' }));
    setDownloaded(true);
  };

  return (
    <form className={styles.editor} onSubmit={submit} noValidate>
      <div className={styles.editor__scroll}>
        <div className={styles.editor__fields}>
          <TaskSchoolFields className={className} subject={subject} onClass={update(setClassName)}
            onSubject={update(setSubject)} prefix="editor" errors={errors} required />
          <TaskSelect label="Тип" value={type} options={taskTypeOptions} onChange={update(setType)} />
          <label className={styles.editor__field}>Тема
            <VoiceField>
              <input id="editor-topic" value={topic} maxLength={100} placeholder="Введите тему" required
                aria-invalid={!!errors.topic || undefined} aria-describedby={errors.topic ? 'editor-topic-error' : undefined}
                onChange={(event) => update(setTopic)(event.currentTarget.value)} />
            </VoiceField>
            {errors.topic && <small id="editor-topic-error" className={styles.editor__error}>{errors.topic}</small>}
          </label>
          <DateField id="editor-date" label="Сдать до" value={dueDate} required invalid={!!errors.dueDate}
            {...(errors.dueDate ? { describedBy: 'editor-date-error' } : {})}
            onChange={update(setDueDate)} />
          {errors.dueDate && <small id="editor-date-error" className={styles.editor__error}>{errors.dueDate}</small>}
        </div>
        <div className={styles.editor__columns}>
          <div className={styles.editor__content}>
            {initialContent.intro && <details className={styles.editor__instructions}>
              <summary>Инструкция для учеников</summary>
              <VoiceField>
                <textarea rows={2} maxLength={4000} aria-label="Инструкция для учеников" value={intro}
                  onChange={(event) => update(setIntro)(event.currentTarget.value)} />
              </VoiceField>
            </details>}
            <TaskContentList kind="item" lines={items} onChange={update(setItems)} error={errors.items} />
            <TaskContentList kind="criterion" lines={criteria} onChange={update(setCriteria)} error={errors.criteria} />
          </div>
        </div>
      </div>
      <footer className={styles.editor__footer}>
        {onReceive && <button type="button" className={styles.editor__receive} onClick={onReceive}>Принять работу</button>}
        {draft.status === 'draft' && <button type="submit" value="draft" className={styles.secondary}>Сохранить черновик</button>}
        <button type="button" className={styles.secondary} onClick={download} title="Скачать в формате TXT">
          <OutlineIcon name="download" size={23} /> Скачать
        </button>
        <button type="submit" value="save" className={styles.primary}>Сохранить задание</button>
        {downloaded && <span className={styles.srOnly} role="status">Задание скачивается в формате TXT.</span>}
      </footer>
    </form>
  );
}

