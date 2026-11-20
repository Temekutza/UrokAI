export const roles = ['teacher', 'parent', 'student'] as const;
export type UserRole = (typeof roles)[number];

export const roleLabels: Record<UserRole, string> = { teacher: 'Учитель', parent: 'Родитель', student: 'Ученик' };

export interface User<Role extends UserRole = UserRole> {
  id: string;
  role: Role;
  name: string;
}

export const demoTeacher = { id: 'teacher-marina', role: 'teacher', name: 'Марина Титова' } satisfies User<'teacher'>;
export const demoParent = { id: 'parent-elena', role: 'parent', name: 'Елена Иванова' } satisfies User<'parent'>;

type DemoStudentAccount = User<'student'> & { studentId: string; classId: string };
export const defaultDemoStudent = {
  id: 'student-account-alexey', role: 'student', studentId: 'student-alexey', name: 'Иванов Алексей', classId: '5a',
} satisfies DemoStudentAccount;

export const demoStudentAccounts: readonly DemoStudentAccount[] = [
  defaultDemoStudent,
  { id: 'student-account-maria', role: 'student', studentId: 'student-maria', name: 'Иванова Мария', classId: '2a' },
  { id: 'student-account-dmitry', role: 'student', studentId: 'student-dmitry', name: 'Иванов Дмитрий', classId: '8b' },
];

export const demoRoles: readonly UserRole[] = roles;

export function sessionValue(key: string, value?: string) {
  try {
    if (value !== undefined) window.sessionStorage.setItem(key, value);
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

