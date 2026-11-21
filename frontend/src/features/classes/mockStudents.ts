import { defaultDemoStudent } from '../../app/demoAccounts';
import { demoDate } from '../../shared/demoDate';
import type { ClassAssignment, ClassStudent } from './types';

export const defaultClassId = defaultDemoStudent.classId;
export const classDemoDay = demoDate;

const [lastName = '', firstName = ''] = defaultDemoStudent.name.split(' ');

export const initialStudents: ClassStudent[] = [{
  id: defaultDemoStudent.studentId,
  classId: defaultDemoStudent.classId,
  firstName,
  lastName,
  progress: 0,
  pending: 0,
  completed: 0,
  lastActivity: null,
  joinedAt: Date.UTC(2026, 8, 1),
  archived: false,
}];

export const initialClassAssignments: readonly ClassAssignment[] = [];
