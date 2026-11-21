export const roles = ['teacher', 'student'] as const;
export type UserRole = (typeof roles)[number];

export const roleLabels: Record<UserRole, string> = { teacher: 'Учитель', student: 'Ученик' };

export interface User<Role extends UserRole = UserRole> {
  id: string;
  role: Role;
  name: string;
}

export const demoTeacher = { id: 'teacher-demo', role: 'teacher', name: 'Анна Соколова' } satisfies User<'teacher'>;

type DemoStudentAccount = User<'student'> & { studentId: string; classId: string };
export const defaultDemoStudent = {
  id: 'student-account-demo', role: 'student', studentId: 'student-demo', name: 'Соколов Илья', classId: 'grade-5',
} satisfies DemoStudentAccount;

export const demoStudentAccounts: readonly DemoStudentAccount[] = [defaultDemoStudent];

export const demoRoles: readonly UserRole[] = roles;

export function sessionValue(key: string, value?: string) {
  try {
    if (value !== undefined) window.sessionStorage.setItem(key, value);
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
