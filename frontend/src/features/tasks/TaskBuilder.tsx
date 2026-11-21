import { useState, type FormEvent } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { VoiceField } from '../../shared/VoiceButton';
import { subjectsFor } from '../sections/school';
import { useWorkspace } from '../sections/workspaceStore';
import { TaskSchoolFields } from './TaskSchoolFields';
import { TaskSelect } from './TaskSelect';
import { taskLevelOptions, taskTypeOptions, type TaskLevel, type TaskType, type TaskRequest } from './types';
import styles from './TasksPage.module.css';

export function TaskBuilder({ onGenerate, onManual, onTemplates, initialClass, preparing = false }: {
  onGenerate: (request: TaskRequest) => void;
  onManual: (request: TaskRequest) => void;
  onTemplates: (request: TaskRequest) => void;
  initialClass: string;
  preparing?: boolean;
}) {
  const { preferences } = useWorkspace();
  const [className, setClassName] = useState(initialClass);
  const [subject, setSubject] = useState(() => {
    const available = subjectsFor(className, preferences.subjects);
    return className && available.length === 1 ? available[0]?.name ?? '' : '';
  });
  const [topic, setTopic] = useState('');
  const [type, setType] = useState<TaskType>('homework');
  const [level, setLevel] = useState<TaskLevel>('basic');
  const [validated, setValidated] = useState(false);
  const request = { topic: topic.trim(), className, subject, type, level };
  const classError = validated && !className ? 'Выберите класс' : undefined;
  const subjectError = validated && !subject ? (subjectsFor(className, preferences.subjects).length
    ? 'Выберите предмет' : 'Нет доступных предметов') : undefined;
  const topicError = validated && !request.topic;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidated(true);
    const invalidId = !className ? 'builder-class' : !subject ? 'builder-subject' : !request.topic ? 'task-topic' : '';
    if (invalidId) {
      document.getElementById(invalidId)?.focus();
      return;
    }
    setValidated(false);
    onGenerate(request);
  };

  return (
    <section className={styles.builder + ' ' + styles.panel} aria-labelledby="task-builder-title">
      <header className={styles.builder__header}>
        <h2 id="task-builder-title">Подготовить задание</h2>
        <div className={styles.builder__actions}>
          <button type="button" className={styles.builder__manual} onClick={() => onManual(request)}>
            <OutlineIcon name="plus" size={18} /> Вручную
          </button>
          <button type="button" onClick={() => onTemplates(request)}><OutlineIcon name="layers" size={19} /> Шаблоны заданий</button>
        </div>
      </header>
      <form onSubmit={submit} className={styles.builder__form} noValidate>
        <div className={styles.builder__parameters}>
          <TaskSchoolFields className={className} subject={subject} onClass={setClassName} onSubject={setSubject} prefix="builder"
            errors={{ ...(classError && { className: classError }), ...(subjectError && { subject: subjectError }) }} required />
          <TaskSelect label="Тип задания" value={type} options={taskTypeOptions} onChange={setType} />
          <TaskSelect label="Уровень" value={level} options={taskLevelOptions} onChange={setLevel} />
        </div>
        <label htmlFor="task-topic">Тема</label>
        <div className={styles.builder__field} data-invalid={topicError || undefined}>
          <VoiceField>
            <input id="task-topic" value={topic} maxLength={90} required aria-invalid={topicError || undefined}
              aria-describedby={topicError ? 'task-topic-error' : undefined}
              placeholder="Например, сравнение дробей" onChange={(event) => setTopic(event.currentTarget.value)} />
          </VoiceField>
          <button type="submit" disabled={preparing}>{preparing ? 'Собираем…' : 'Подготовить с ИИ'}</button>
        </div>
        {topicError && <small id="task-topic-error" className={styles.builder__error}>Укажите тему задания</small>}
      </form>
    </section>
  );
}

