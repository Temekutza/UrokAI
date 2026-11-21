import { classGroups, subjectsFor } from '../sections/school';
import { useWorkspace } from '../sections/workspaceStore';
import { TaskSelect, type TaskOption } from './TaskSelect';

export const namedOptions = (names: readonly string[]): TaskOption[] => names.map((name) => ({ value: name, label: name }));

export function taskClassOptions(names: readonly string[]): TaskOption[] {
  const unique = [...new Set(names.filter(Boolean))];
  const grouped = classGroups(unique.map((name) => ({ name })))
    .flatMap(({ label, classes }) => classes.map(({ name }) => ({ value: name, label: name, group: label })));
  return [...grouped, ...namedOptions(unique.filter((name) => !grouped.some(({ value }) => name === value)))];
}

export function TaskSchoolFields({ className, subject, onClass, onSubject, prefix, errors, required }: {
  className: string;
  subject: string;
  onClass: (name: string) => void;
  onSubject: (name: string) => void;
  prefix: string;
  errors: { className?: string; subject?: string };
  required?: boolean;
}) {
  const { classes, preferences } = useWorkspace();
  const available = subjectsFor(className, preferences.subjects).map(({ name }) => name);
  const subjects = [...new Set([...available, ...(subject ? [subject] : [])])];
  const changeClass = (name: string) => {
    onClass(name);
    if (!subjectsFor(name, preferences.subjects).some((item) => item.name === subject)) onSubject('');
  };
  return <>
    <TaskSelect id={prefix + '-class'} label="Класс" value={className}
      options={taskClassOptions([...classes.map(({ name }) => name), className])}
      placeholder="Выберите класс" onChange={changeClass} error={errors.className} required={!!required} />
    <TaskSelect id={prefix + '-subject'} label="Предмет" value={subject} options={namedOptions(subjects)}
      placeholder={subjects.length ? 'Выберите предмет' : 'Нет доступных предметов'} onChange={onSubject}
      error={errors.subject} required={!!required} />
  </>;
}

