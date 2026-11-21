import { demoRoles, type UserRole } from './demoAccounts';
import { pages, type CabinetPage, type FamilyPage, type Page } from './navigation';

const studentPages: readonly FamilyPage[] = ['tasks'];

export type CabinetRoute = { role: 'teacher'; page: Page } | { role: 'student'; page: FamilyPage };

const retired = new Set(['documents', 'assistant']);

export function routeFor(role: UserRole, page: string): CabinetRoute {
  if (!demoRoles.includes(role) || role === 'teacher') {
    const found = pages.find((candidate) => candidate === page);
    return { role: 'teacher', page: found && !retired.has(found) ? found : 'home' };
  }
  return { role: 'student', page: studentPages.find((candidate) => candidate === page) ?? 'tasks' };
}

export function routeHash(role: UserRole, page: CabinetPage) {
  return '#/' + (role === 'teacher' ? '' : role + '/') + routeFor(role, page).page;
}

export function getRoute(): CabinetRoute {
  const parts = window.location.hash.replace(/^#\//u, '').split('/');
  const [first = '', second = ''] = parts;
  if (first === 'student') return routeFor('student', parts.length <= 2 ? second : '');
  return routeFor('teacher', parts.length === 1 ? first : '');
}

export const isTeacherPage = (page: CabinetPage): page is Page => pages.some((candidate) => candidate === page);

