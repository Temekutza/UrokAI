import { useState } from 'react';
import { sessionValue } from '../../../app/demoAccounts';
import { OutlineIcon } from '../../../shared/OutlineIcon';
import { longTaskDate } from '../../tasks/taskDates';
import { useWorkspace } from '../../sections/workspaceStore';
import { CabinetSelect } from '../CabinetSelect';
import { assignmentsForStudent, assignmentStatuses, isOverdue, studentAssignmentStatus, subjectName, teacherName } from '../schoolData';
import type { Student } from '../types';
import { AssignmentBadge } from './AssignmentBadge';
import { AssignmentDetails } from './AssignmentDetails';
import styles from './StudentAssignmentsPage.module.css';
import cabinet from '../Cabinet.module.css';

export function StudentAssignmentsPage({ userId, student }: { userId: string; student: Student }) {
  const workspace = useWorkspace();
  const prefix = 'urokai.demo.tasks.' + userId + '.';
  const [subjectFilter, setSubjectFilter] = useState(() => sessionValue(prefix + 'subject') ?? '');
  const [teacherFilter, setTeacherFilter] = useState(() => sessionValue(prefix + 'teacher') ?? '');
  const [statusFilter, setStatusFilter] = useState(() => sessionValue(prefix + 'status') ?? '');
  const [opened, setOpened] = useState('');
  const assignments = assignmentsForStudent(workspace, student).map((assignment) => ({
    assignment, status: studentAssignmentStatus(workspace, student.id, assignment),
  }));
  const subjects = [...new Set(assignments.map(({ assignment }) => assignment.subjectId))]
    .sort((a, b) => subjectName(a).localeCompare(subjectName(b), 'ru'));
  const teachers = [...new Set(assignments.map(({ assignment }) => assignment.teacherId))]
    .sort((a, b) => teacherName(a).localeCompare(teacherName(b), 'ru'));
  const subject = subjects.includes(subjectFilter) ? subjectFilter : '';
  const teacher = teachers.includes(teacherFilter) ? teacherFilter : '';
  const status = Object.hasOwn(assignmentStatuses, statusFilter) ? statusFilter : '';
  const visible = assignments.filter(({ assignment, status: itemStatus }) => (!subject || assignment.subjectId === subject)
    && (!teacher || assignment.teacherId === teacher) && (!status || itemStatus === status));
  const selected = assignments.find(({ assignment }) => assignment.id === opened);

  const updateFilter = (key: string, setValue: (value: string) => void) => (value: string) => {
    sessionValue(prefix + key, value);
    setValue(value);
  };
  const changeSubject = updateFilter('subject', setSubjectFilter);
  const changeTeacher = updateFilter('teacher', setTeacherFilter);
  const changeStatus = updateFilter('status', setStatusFilter);

  return <>
    <div className={styles.filters} aria-label="Фильтры заданий" role="group">
      <CabinetSelect visibleLabel label="Предмет" value={subject} onChange={changeSubject}>
        <option value="">Все предметы</option>
        {subjects.map((id) => <option key={id} value={id}>{subjectName(id)}</option>)}
      </CabinetSelect>
      <CabinetSelect visibleLabel label="Преподаватель" value={teacher} onChange={changeTeacher}>
        <option value="">Все преподаватели</option>
        {teachers.map((id) => <option key={id} value={id}>{teacherName(id)}</option>)}
      </CabinetSelect>
      <CabinetSelect visibleLabel label="Статус" value={status} onChange={changeStatus}>
        <option value="">Все статусы</option>
        {Object.entries(assignmentStatuses).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </CabinetSelect>
    </div>

    {visible.length ? <ul className={styles.assignments} aria-label="Полученные задания">
      {visible.map(({ assignment, status: itemStatus }) => <li key={assignment.id} className={cabinet.card + ' ' + styles.assignment}>
        <div className={styles.assignment__copy}>
          <p className={styles.assignment__byline}><OutlineIcon name="book" size={17} />
            {subjectName(assignment.subjectId)} <span>·</span> {teacherName(assignment.teacherId)}
          </p>
          <h2>{assignment.title}</h2>
          <p className={styles.assignment__description}>{assignment.description}</p>
        </div>
        <div className={styles.assignment__actions}>
          <AssignmentBadge status={itemStatus} />
          {isOverdue(assignment) && itemStatus !== 'overdue' && <small className={styles.assignment__late}>Срок прошёл</small>}
          {assignment.dueDate && <time dateTime={assignment.dueDate}><OutlineIcon name="calendar" size={16} />
            До {longTaskDate(assignment.dueDate)}
          </time>}
          <button type="button" className={cabinet.button} aria-label={'Открыть «' + assignment.title + '» · ' + teacherName(assignment.teacherId)}
            onClick={() => setOpened(assignment.id)}>Открыть <OutlineIcon name="chevron" size={17} /></button>
        </div>
      </li>)}
    </ul> : <div className={cabinet.card} role="status">
      <p>{assignments.length ? 'По этим фильтрам заданий нет.' : 'У вас пока нет заданий.'}</p>
      {!!assignments.length && <button type="button" className={cabinet.button} onClick={() => {
        changeSubject(''); changeTeacher(''); changeStatus('');
      }}>Сбросить фильтры</button>}
    </div>}
    {selected && <AssignmentDetails userId={userId} studentId={student.id} assignment={selected.assignment}
      status={selected.status} onClose={() => setOpened('')} />}
  </>;
}

