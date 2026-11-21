import { lazy, Suspense } from 'react';
import type { User } from '../../app/demoAccounts';
import { LoadingView } from '../../app/LoadingView';
import { taskMastheadDate } from '../tasks/taskDates';
import { studentForUser } from './schoolData';
import styles from './Cabinet.module.css';

const StudentAssignmentsPage = lazy(async () => ({ default: (await import('./assignments/StudentAssignmentsPage')).StudentAssignmentsPage }));

export function FamilyCabinet({ user }: { user: User<'student'> }) {
  const student = studentForUser(user.id);
  return <div className={styles.cabinet}>
    <header className={styles.cabinet__header}>
      <p className={styles.cabinet__date}>{taskMastheadDate}</p>
      <h1>Домашние задания</h1>
      <p className={styles.cabinet__lead}>Откройте задание и подгрузите работу</p>
    </header>
    {!student ? <p className={styles.empty} role="status">Профиль ученика пока не найден.</p>
      : <Suspense fallback={<LoadingView />}>
        <StudentAssignmentsPage userId={user.id} student={student} />
      </Suspense>}
  </div>;
}
