import { rosterStudents, rosterTeacher } from './demoRoster';

export const roles = ['teacher', 'student'] as const;
export type UserRole = (typeof roles)[number];

export const roleLabels: Record<UserRole, string> = { teacher: 'Учитель', student: 'Ученик' };

export interface User<Role extends UserRole = UserRole> {
  id: string;
  role: Role;
  name: string;
}

export const demoTeacher = { id: rosterTeacher.accountId, role: 'teacher', name: rosterTeacher.name } satisfies User<'teacher'>;

type DemoStudentAccount = User<'student'> & { studentId: string; classId: string };
export const demoStudentAccounts: readonly DemoStudentAccount[] = rosterStudents.map((student) => ({
  id: student.accountId, role: 'student', studentId: student.studentId, name: student.name, classId: student.classId,
}));
const fallbackStudent = demoStudentAccounts[0];
if (!fallbackStudent) throw new Error('В демо-наборе нет учеников');
export const defaultDemoStudent = demoStudentAccounts.find((student) => student.studentId === 'student-demo') ?? fallbackStudent;

export const demoRoles: readonly UserRole[] = roles;

export function sessionValue(key: string, value?: string) {
  try {
    if (value !== undefined) window.sessionStorage.setItem(key, value);
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
