import { memo, useCallback, type ChangeEvent } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { formatActivity, studentName } from './studentData';
import { StudentAvatar } from './StudentAvatar';
import type { ClassStudent, StudentFilter, StudentSort } from './types';
import styles from './ClassPage.module.css';

export const rosterPageSize = 7;

interface RowProps {
  student: ClassStudent;
  position: number;
  onOpen: (id: string) => void;
  onMenu: (id: string) => void;
}

const StudentRow = memo(function StudentRow({ student, position, onOpen, onMenu }: RowProps) {
  const open = useCallback(() => onOpen(student.id), [onOpen, student.id]);
  const menu = useCallback(() => onMenu(student.id), [onMenu, student.id]);
  const fullName = studentName(student);
  return (
    <tr>
      <td className={styles.roster__number}>{position}</td>
      <th scope="row">
        <button className={styles.roster__student} type="button" onClick={open}>
          <StudentAvatar firstName={student.firstName} lastName={student.lastName}
            {...(student.photoIndex === undefined ? {} : { photoIndex: student.photoIndex })} />
          <span>{fullName}</span>
        </button>
      </th>
      <td>
        <div className={styles.roster__progress}>
          <progress max={100} value={student.progress} aria-hidden="true" /><span>{student.progress}%</span>
        </div>
      </td>
      <td><span className={styles.roster__metric}><OutlineIcon name="file" size={18} />{student.pending}</span></td>
      <td><span className={styles.roster__metric}><OutlineIcon name="tick" size={18} />{student.completed}</span></td>
      <td className={styles.roster__activity}>
        {student.lastActivity ? <time dateTime={student.lastActivity}>{formatActivity(student.lastActivity)}</time> : 'Пока нет'}
      </td>
      <td className={styles.roster__actions}>
        <button type="button" aria-label={`Действия для ${fullName}`} onClick={menu}><span aria-hidden="true" /></button>
      </td>
    </tr>
  );
});

const filters = [
  { value: 'active', label: 'Все ученики' },
  { value: 'review', label: 'Есть на проверке' },
  { value: 'inactive', label: 'Без активности' },
  { value: 'archived', label: 'В архиве' },
] as const;
const sorters = [
  { value: 'activity', label: 'По активности' },
  { value: 'progress', label: 'По прогрессу' },
  { value: 'name', label: 'По фамилии' },
  { value: 'newest', label: 'Сначала новые' },
] as const;

interface Props {
  students: readonly ClassStudent[];
  hasStudents: boolean;
  query: string;
  filter: StudentFilter;
  sort: StudentSort;
  page: number;
  onQuery: (query: string) => void;
  onFilter: (filter: StudentFilter) => void;
  onSort: (sort: StudentSort) => void;
  onPage: (page: number) => void;
  onProgress: () => void;
  onOpen: (id: string) => void;
  onMenu: (id: string) => void;
  onAdd: () => void;
  onReset: () => void;
}

export const StudentTable = memo(function StudentTable({
  students, hasStudents, query, filter, sort, page, onQuery, onFilter, onSort, onPage, onProgress, onOpen, onMenu, onAdd, onReset,
}: Props) {
  const start = page * rosterPageSize;
  const end = Math.min(start + rosterPageSize, students.length);
  const next = useCallback(() => onPage(page + 1), [onPage, page]);
  const previous = useCallback(() => onPage(page - 1), [onPage, page]);
  const search = useCallback((event: ChangeEvent<HTMLInputElement>) => onQuery(event.currentTarget.value), [onQuery]);
  const changeFilter = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    const value = filters.find((item) => item.value === event.currentTarget.value)?.value;
    if (value) onFilter(value);
  }, [onFilter]);
  const changeSort = useCallback((event: ChangeEvent<HTMLSelectElement>) => {
    const value = sorters.find((item) => item.value === event.currentTarget.value)?.value;
    if (value) onSort(value);
  }, [onSort]);

  return (
    <section className={`${styles.panel} ${styles.roster}`} aria-labelledby="student-roster">
      <header className={styles.roster__header}>
        <h2 id="student-roster">Список учеников</h2>
        <div className={styles.roster__toolbar}>
          <div className={styles.roster__search}>
            <OutlineIcon name="search" size={22} /><input type="search" aria-label="Поиск по ученикам" placeholder="Поиск по ученикам"
              value={query} onChange={search} />
          </div>
          <label className={styles.roster__select}>
            <select id="student-filter" aria-label="Фильтр учеников" value={filter} onChange={changeFilter}>
              {filters.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
            <OutlineIcon name="down" size={17} />
          </label>
          <label className={styles.roster__select}>
            <select aria-label="Сортировка учеников" value={sort} onChange={changeSort}>
              {sorters.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
            <OutlineIcon name="down" size={17} />
          </label>
        </div>
      </header>
      {students.length ? (
        <>
          <table className={styles.roster__table} aria-labelledby="student-roster">
            <colgroup><col className={styles.roster__colNumber} /><col className={styles.roster__colName} />
              <col className={styles.roster__colProgress} /><col className={styles.roster__colMetric} />
              <col className={styles.roster__colMetric} /><col /><col className={styles.roster__colActions} /></colgroup>
            <thead><tr><th scope="col">#</th><th scope="col">Ученик</th>
              <th scope="col" aria-sort={sort === 'progress' ? 'descending' : undefined}>
                <span className={styles.roster__progressTitle}>Прогресс <button type="button" onClick={onProgress} aria-label="Как считается прогресс">
                  <OutlineIcon name="info" size={15} /></button></span>
              </th>
              <th scope="col">На проверке</th><th scope="col">Выполнено</th>
              <th scope="col" aria-sort={sort === 'activity' ? 'descending' : undefined}>Последняя активность</th>
              <th scope="col" aria-label="Действия" /></tr></thead>
            <tbody>{students.slice(start, end).map((student, index) => <StudentRow key={student.id}
              student={student} position={start + index + 1} onOpen={onOpen} onMenu={onMenu} />)}</tbody>
          </table>
          {students.length > rosterPageSize && <footer className={styles.roster__pagination}>
            <span role="status" aria-atomic="true">{start + 1}–{end} из {students.length}</span>
            <div>
              <button type="button" aria-label="Предыдущая страница учеников" disabled={page === 0} onClick={previous}><OutlineIcon name="chevronLeft" size={20} /></button>
              <button type="button" aria-label="Следующая страница учеников" disabled={end === students.length} onClick={next}><OutlineIcon name="chevron" size={20} /></button>
            </div>
          </footer>}
        </>
      ) : (
        <div className={styles.roster__empty}>
          <p role="status">{!hasStudents ? 'В этом классе пока нет учеников.' : filter === 'archived' && !query.trim()
            ? 'В архиве пока никого нет.' : 'Ученики не найдены.'}</p>
          <button type="button" onClick={hasStudents ? onReset : onAdd}>{hasStudents ? 'Сбросить фильтры' : 'Добавить ученика'}</button>
        </div>
      )}
    </section>
  );
});
