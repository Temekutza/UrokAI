import { classGroups, subjectsFor } from './school';
import type { Classroom } from './types';
import { useWorkspace } from './workspaceStore';

export function ClassOptions({ classes, byId = false }: { classes: readonly Classroom[]; byId?: boolean }) {
  return classGroups(classes).map(({ label, classes: group }) => group.length > 0 && (
    <optgroup key={label} label={label}>
      {group.map(({ id, name }) => <option key={id} value={byId ? id : name}>{name}</option>)}
    </optgroup>
  ));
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
  const classChange = (name: string) => {
    onClass(name);
    if (!subjectsFor(name, preferences.subjects).some((item) => item.name === subject)) onSubject('');
  };
  return <>
    <label>Класс
      <select name="className" value={className} onChange={(event) => classChange(event.currentTarget.value)} required={required}>
        <option value="">Выберите класс</option>
        {flatClasses ? classGroups(classes).flatMap(({ classes: entries }) => entries.map(({ id, name }) => <option key={id}>{name}</option>))
          : <ClassOptions classes={classes} />}
      </select>
    </label>
    <label>Предмет
      <select name="subject" value={subject} onChange={(event) => onSubject(event.currentTarget.value)} required={required}>
        <option value="">{available.length ? 'Выберите предмет' : 'Добавьте предмет в настройках'}</option>
        {available.map(({ name }) => <option key={name}>{name}</option>)}
        {subject && !available.some(({ name }) => name === subject) && <option>{subject}</option>}
      </select>
    </label>
  </>;
}
