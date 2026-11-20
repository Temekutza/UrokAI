import { useState, type FormEvent } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { SchoolFields } from '../sections/SchoolFields';
import { subjectsFor } from '../sections/school';
import { useWorkspace } from '../sections/workspaceStore';
import { taskLevels, taskTypes, type TaskLevel, type TaskType, type TaskRequest } from './types';
import styles from './TasksPage.module.css';

export function TaskBuilder({ onGenerate, onTemplates, initialClass }: {
  onGenerate: (request: TaskRequest) => void;
  onTemplates: (request: TaskRequest) => void;
  initialClass: string;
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
  const request = { topic: topic.trim(), className, subject, type, level };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (request.topic) onGenerate(request);
  };

  return (
    <section className={`${styles.panel} ${styles.builder}`} aria-labelledby="task-builder-title">
      <div className={styles.builder__body}>
        <header className={styles.builder__header}>
          <h2 id="task-builder-title">Подготовить задание</h2>
          <button type="button" onClick={() => onTemplates(request)}><OutlineIcon name="layers" size={20} /> Шаблоны заданий</button>
        </header>
        <form onSubmit={submit} className={styles.builder__form}>
          <div className={styles.builder__parameters}>
            <SchoolFields className={className} subject={subject} onClass={setClassName} onSubject={setSubject} required />
            <label>Тип задания
              <select value={type} onChange={(event) => setType(event.currentTarget.value as TaskType)}>
                {Object.entries(taskTypes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <label>Уровень
              <select value={level} onChange={(event) => setLevel(event.currentTarget.value as TaskLevel)}>
                {Object.entries(taskLevels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
          </div>
          <label htmlFor="task-topic">Тема</label>
          <div className={styles.builder__field}>
            <input id="task-topic" value={topic} maxLength={90} required pattern=".*\S.*"
              placeholder="Например, сравнение дробей" onChange={(event) => setTopic(event.currentTarget.value)} />
            <button type="submit">Подготовить с ИИ</button>
          </div>
        </form>
      </div>
    </section>
  );
}
