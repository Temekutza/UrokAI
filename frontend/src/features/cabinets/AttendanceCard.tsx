import { OutlineIcon, type OutlineName } from '../../shared/OutlineIcon';
import { longTaskDate } from '../tasks/taskDates';
import { CabinetSelect } from './CabinetSelect';
import { schoolMonth } from './schoolData';
import type { AttendanceRecord, AttendanceStatus } from './types';
import styles from './Cabinet.module.css';

const attendanceLabels: Record<AttendanceStatus, { tag: string; summary: string; icon: OutlineName }> = {
  present: { tag: 'Присутствовал', summary: 'Присутствовал', icon: 'check' },
  sick: { tag: 'Был на больничном', summary: 'Был на больничном', icon: 'calendar' },
  absent: { tag: 'Отсутствовал', summary: 'Пропусков', icon: 'close' },
};
const statuses = ['present', 'sick', 'absent'] as const;
const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'UTC' });
const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', timeZone: 'UTC' });
const previousMonth = new Date(Date.UTC(Number(schoolMonth.slice(0, 4)), Number(schoolMonth.slice(5)) - 2, 1)).toISOString().slice(0, 7);
export const schoolMonths = [schoolMonth, previousMonth] as const;

export function AttendanceCard({ records, month, onMonth, full = false }: {
  records: readonly AttendanceRecord[]; month: string; onMonth: (month: string) => void; full?: boolean;
}) {
  const counts: Record<AttendanceStatus, number> = { present: 0, sick: 0, absent: 0 };
  for (const record of records) counts[record.status]++;

  return <section className={styles.card} aria-labelledby="cabinet-attendance-title">
    <header className={styles.card__header}>
      <h2 id="cabinet-attendance-title"><OutlineIcon name="calendar" /> Посещаемость</h2>
      <CabinetSelect label="Месяц посещаемости" value={month} onChange={onMonth}>
        {schoolMonths.map((item) => {
          const label = monthFormat.format(new Date(item + '-01'));
          return <option key={item} value={item}>{item === schoolMonth ? 'Текущий месяц' : (label[0]?.toUpperCase() ?? '') + label.slice(1)}</option>;
        })}
      </CabinetSelect>
    </header>
    <dl className={styles.attendance__totals}>
      {statuses.map((status) => <div key={status} data-status={status}>
        <dt>{attendanceLabels[status].summary}</dt><dd>{counts[status]}</dd>
      </div>)}
    </dl>
    {records.length ? <ul className={styles.attendance__dates}>
      {(full ? records : records.slice(0, 5)).map(({ date, status }) => <li key={date}>
        <time dateTime={date}>{longTaskDate(date)}, {weekday.format(new Date(date))}</time>
        <span data-status={status} className={styles.attendance__tag}>
          <OutlineIcon name={attendanceLabels[status].icon} size={17} />{attendanceLabels[status].tag}
        </span>
      </li>)}
    </ul> : <p role="status" className={styles.empty}>За выбранный месяц записей пока нет.</p>}
  </section>;
}

