import roster from './demoRoster.json';

export interface RosterStudent {
  accountId: string;
  studentId: string;
  name: string;
  login: string;
  classId: string;
  progress: number;
  pending: number;
  completed: number;
  lastActivity: string | null;
  joinedAt: string;
}

export const rosterTeacher = roster.teacher;
export const rosterStudents: readonly RosterStudent[] = roster.students;
