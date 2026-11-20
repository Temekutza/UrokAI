import { lazy, Suspense, useState } from 'react';
import { demoStudentAccounts, roleLabels, sessionValue, type User } from '../../app/demoAccounts';
import type { FamilyPage } from '../../app/navigation';
import { LoadingView } from '../../app/LoadingView';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { useWorkspace } from '../sections/workspaceStore';
import { taskMastheadDate } from '../tasks/taskDates';
import { AttendanceCard, schoolMonths } from './AttendanceCard';
import { CabinetSelect } from './CabinetSelect';
import { GradeCard } from './GradeCard';
import { attendanceFor, childrenForParent, classForStudent, gradesFor, schoolMonth, schoolQuarter, studentForUser } from './schoolData';
import type { Quarter, Student } from './types';
import styles from './Cabinet.module.css';

const StudentAssignmentsPage = lazy(async () => ({ default: (await import('./assignments/StudentAssignmentsPage')).StudentAssignmentsPage }));

function identity(student: Student) {
  return [student.name, classForStudent(student)].filter(Boolean).join(', ');
}

export function FamilyCabinet({ user, page, onNavigate, onStudentAccount, notifications, onNotifications }: {
  user: User<'parent' | 'student'>;
  page: FamilyPage;
  onNavigate: (page: FamilyPage) => void;
  onStudentAccount: (id: string) => void;
  notifications: boolean;
  onNotifications: (value: boolean) => void;
}) {
  const workspace = useWorkspace();
  const childKey = 'urokai.demo.child.' + user.id;
  const [childId, setChildId] = useState(() => sessionValue(childKey));
  const parent = user.role === 'parent';
  const children = parent ? childrenForParent(user.id) : [];
  const student = parent ? children.find(({ id }) => id === childId) ?? children[0] : studentForUser(user.id);

  const periodKey = 'urokai.demo.quarter.' + user.id;
  const monthKey = 'urokai.demo.month.' + user.id;
  const [quarter, setQuarter] = useState<Quarter>(() => {
    const saved = sessionValue(periodKey);
    return saved === 'first' || saved === 'second' ? saved : schoolQuarter;
  });
  const [month, setMonth] = useState(() => schoolMonths.find((item) => item === sessionValue(monthKey)) ?? schoolMonth);

  const title = page === 'home' ? (parent ? 'Личный кабинет родителя' : 'Личный кабинет ученика')
    : page === 'grades' ? 'Оценки' : page === 'attendance' ? 'Посещаемость' : page === 'tasks' ? 'Задания' : 'Настройки';
  const description = page === 'home' ? (parent ? 'Успеваемость и посещаемость вашего ребёнка' : 'Ваши оценки, посещаемость и задания')
    : page === 'tasks' ? 'Откройте задание, чтобы узнать подробности или сдать работу' : '';

  return <div className={styles.cabinet}>
    <header className={styles.cabinet__header}>
      <p className={styles.cabinet__date}>{taskMastheadDate}</p>
      <h1>{title}</h1>
      {description && <p className={styles.cabinet__lead}>{description}</p>}
    </header>
    {page === 'settings' ? <section className={styles.card + ' ' + styles.settings} aria-labelledby="cabinet-settings-title">
      <h2 id="cabinet-settings-title">Профиль и уведомления</h2>
      <p><strong>{user.name}</strong> · {roleLabels[user.role]}</p>
      <label className={styles.settings__toggle}><input type="checkbox" checked={notifications}
        onChange={(event) => onNotifications(event.currentTarget.checked)} /> Показывать уведомления</label>
      {!parent && <div className={styles.settings__demo}>
        <CabinetSelect visibleLabel label="Демо-аккаунт ученика" value={user.id} onChange={onStudentAccount}>
          {demoStudentAccounts.map((account) => {
            const profile = studentForUser(account.id);
            return <option value={account.id} key={account.id}>{profile ? identity(profile) : account.name}</option>;
          })}
        </CabinetSelect>
        <small>Смена демо-аккаунта открывает отдельный кабинет. Для просмотра своих заданий выберите «Задания» в меню.</small>
      </div>}
    </section> : !student ? <p className={styles.empty} role="status">{parent ? 'С этим профилем пока не связан ни один ученик.' : 'Профиль ученика пока не найден.'}</p>
      : page === 'tasks' && !parent ? <Suspense fallback={<LoadingView />}>
        <StudentAssignmentsPage userId={user.id} student={student} />
      </Suspense> : <>
        <div className={styles.identity}>
          <span className={styles.identity__label}><OutlineIcon name="person" /> {parent ? 'Мой ребёнок' : 'Ученик'}</span>
          {parent ? <CabinetSelect label="Мой ребёнок" value={student.id} onChange={(id) => {
            if (!children.some((child) => child.id === id)) return;
            setChildId(id);
            sessionValue(childKey, id);
          }}>
            {children.map((child) => <option key={child.id} value={child.id}>{identity(child)}</option>)}
          </CabinetSelect> : <strong className={styles.identity__name}>{identity(student)}</strong>}
        </div>
        <div className={styles.cabinet__panels} data-overview={page === 'home' || undefined} key={student.id}>
          {(page === 'home' || page === 'grades') && <GradeCard records={gradesFor(workspace, student, quarter)} quarter={quarter}
            onQuarter={(value) => { setQuarter(value); sessionValue(periodKey, value); }} full={page === 'grades'}
            {...(!parent && page === 'home' && { onTasks: () => onNavigate('tasks') })} />}
          {(page === 'home' || page === 'attendance') && <AttendanceCard records={attendanceFor(student.id, month)}
            month={month} onMonth={(value) => { setMonth(value); sessionValue(monthKey, value); }} full={page === 'attendance'} />}
        </div>
      </>}
  </div>;
}

