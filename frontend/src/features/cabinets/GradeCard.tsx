import { useState } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { longTaskDate } from '../tasks/taskDates';
import { CabinetDialog } from './CabinetDialog';
import { CabinetSelect } from './CabinetSelect';
import { schoolQuarter, subjectName, teacherName } from './schoolData';
import type { Grade, Quarter } from './types';
import styles from './Cabinet.module.css';

const averageFormat = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const average = (grades: readonly Grade[]) => averageFormat.format(grades.reduce((sum, { value }) => sum + value, 0) / grades.length);

export function GradeCard({ records, quarter, onQuarter, onTasks, full = false }: {
  records: readonly Grade[]; quarter: Quarter; onQuarter: (quarter: Quarter) => void; onTasks?: () => void; full?: boolean;
}) {
  const [detailsId, setDetailsId] = useState('');
  const grouped = new Map<string, Grade[]>();
  for (const grade of records) {
    const entries = grouped.get(grade.subjectId);
    if (entries) entries.push(grade);
    else grouped.set(grade.subjectId, [grade]);
  }
  const rows = [...grouped].map(([subjectId, entries]) => ({ subjectId, entries: [...entries].sort((a, b) => b.date.localeCompare(a.date)) }));
  const details = rows.find(({ subjectId }) => subjectId === detailsId);
  const change = (period: string) => {
    if (period === 'first' || period === 'second') onQuarter(period);
    setDetailsId('');
  };

  return <section className={styles.card} aria-labelledby="cabinet-grades-title">
    <header className={styles.card__header}>
      <h2 id="cabinet-grades-title"><OutlineIcon name="chart" /> Успеваемость</h2>
      <div className={styles.card__controls}>
        {onTasks && <button type="button" className={styles.button} data-variant="lilac" onClick={onTasks}>
          <OutlineIcon name="upload" size={19} /> Сдать работу
        </button>}
        <CabinetSelect label="Учебный период" value={quarter} onChange={change}>
          <option value="second">{schoolQuarter === 'second' ? 'Текущая четверть' : '2-я четверть'}</option>
          <option value="first">{schoolQuarter === 'first' ? 'Текущая четверть' : '1-я четверть'}</option>
        </CabinetSelect>
      </div>
    </header>
    {rows.length ? <table className={styles.grades}>
      <thead><tr><th scope="col">Предмет</th><th scope="col">Средняя оценка</th><th scope="col">Оценки</th></tr></thead>
      <tbody>
        {rows.map(({ subjectId, entries }) => <tr key={subjectId}>
          <th scope="row"><button type="button" aria-label={'Оценки по предмету «' + subjectName(subjectId) + '»'}
            onClick={() => setDetailsId(subjectId)}>{subjectName(subjectId)}</button></th>
          <td><strong className={styles.grades__average}>{average(entries)}</strong></td>
          <td><div className={styles.grades__marks}>
            {(full ? entries : entries.slice(0, 5)).map(({ id, value }) => <span key={id} className={styles.grades__mark}>{value}</span>)}
            <OutlineIcon name="chevron" size={17} className={styles.grades__arrow} />
          </div></td>
        </tr>)}
      </tbody>
    </table> : <p role="status" className={styles.empty}>За выбранную четверть оценок пока нет.</p>}
    {details && <CabinetDialog title={subjectName(details.subjectId)} onClose={() => setDetailsId('')}>
      <p className={styles.dialog__meta}>Средняя оценка <strong className={styles.grades__average}>{average(details.entries)}</strong></p>
      <ul className={styles.grades__details}>
        {details.entries.map(({ id, label, teacherId, date, value }) => <li key={id}>
          <div><strong>{label}</strong><small>{longTaskDate(date)} · {teacherName(teacherId)}</small></div>
          <span className={styles.grades__mark} aria-label={'Оценка ' + value}>{value}</span>
        </li>)}
      </ul>
    </CabinetDialog>}
  </section>;
}

