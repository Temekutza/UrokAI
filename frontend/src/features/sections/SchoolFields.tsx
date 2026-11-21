import { SelectField, type SelectOption } from '../../shared/SelectField';
import { classGroups, subjectsFor } from './school';
import type { Classroom } from './types';
import { useWorkspace } from './workspaceStore';

export function classSelectOptions(classes: readonly Classroom[], byId = false): SelectOption[] {
  return classGroups(classes).flatMap(({ label, classes: group }) =>
    group.map(({ id, name }) => ({ value: byId ? id : name, label: name, group: label })));
}

export function SchoolFields({ className, subject, onClass, onSubject, required = false, flatClasses = false }: {
  className: string;
  subject: string;
  onClass: (name: string) => void;
  onSubject: (name: string) => void;
  required?: boolean;
  flatClasses?: boolean;
}) {
  const { classes, preferences } = useWorkspace();
  const available = subjectsFor(className, preferences.subjects);
  const subjects = [...new Set([...available.map(({ name }) => name), ...(subject ? [subject] : [])])];
  const classChange = (name: string) => {
    onClass(name);
    if (!subjectsFor(name, preferences.subjects).some((item) => item.name === subject)) onSubject('');
  };
  const classOptions = flatClasses
    ? classGroups(classes).flatMap(({ classes: entries }) => entries.map(({ name }) => ({ value: name, label: name })))
    : classSelectOptions(classes);
  return <>
    <SelectField name="className" label="Класс" value={className} onChange={classChange} required={required}
      placeholder="Выберите класс" options={classOptions} />
    <SelectField name="subject" label="Предмет" value={subject} onChange={onSubject} required={required}
      placeholder={subjects.length ? 'Выберите предмет' : 'Нет доступных предметов'}
      options={subjects.map((name) => ({ value: name, label: name }))} />
  </>;
}
