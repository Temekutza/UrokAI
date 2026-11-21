import { defaultDemoStudent } from '../../app/demoAccounts';
import { rosterStudents } from '../../app/demoRoster';
import { demoDate } from '../../shared/demoDate';
import type { ClassAssignment, ClassStudent } from './types';

export const defaultClassId = defaultDemoStudent.classId;
export const classDemoDay = demoDate;

const joinedAt = (value: string) => {
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : Date.UTC(2026, 8, 1);
};

export const initialStudents: ClassStudent[] = rosterStudents.map((student) => {
  const [lastName = '', firstName = ''] = student.name.split(' ');
  return {
    id: student.studentId,
    classId: student.classId,
    firstName,
    lastName,
    progress: student.progress,
    pending: student.pending,
    completed: student.completed,
    lastActivity: student.lastActivity,
    joinedAt: joinedAt(student.joinedAt),
    archived: false,
  };
});

export const initialClassAssignments: readonly ClassAssignment[] = [];
