import { demoRoles, type UserRole } from './demoAccounts';
import { pages, type CabinetPage, type FamilyPage, type Page } from './navigation';

const parentPages: readonly FamilyPage[] = ['home', 'grades', 'attendance', 'settings'];
const studentPages: readonly FamilyPage[] = [...parentPages, 'tasks'];

export type CabinetRoute = { role: 'teacher'; page: Page } | { role: 'parent' | 'student'; page: FamilyPage };

export function routeFor(role: UserRole, page: string): CabinetRoute {
  if (!demoRoles.includes(role) || role === 'teacher') {
    return { role: 'teacher', page: pages.find((candidate) => candidate === page) ?? 'home' };
  }
  const allowed = role === 'student' ? studentPages : parentPages;
  return { role, page: allowed.find((candidate) => candidate === page) ?? 'home' };
}

export function routeHash(role: UserRole, page: CabinetPage) {
  return '#/' + (role === 'teacher' ? '' : role + '/') + routeFor(role, page).page;
}

export function getRoute(): CabinetRoute {
  const parts = window.location.hash.replace(/^#\//u, '').split('/');
  const [first = '', second = ''] = parts;
  if (first === 'parent' || first === 'student') return routeFor(first, parts.length <= 2 ? second : '');
  return routeFor('teacher', parts.length === 1 ? first : '');
}

export const isTeacherPage = (page: CabinetPage): page is Page => pages.some((candidate) => candidate === page);

