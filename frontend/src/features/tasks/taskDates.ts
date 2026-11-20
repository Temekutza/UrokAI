import { demoDate } from '../../shared/demoDate';
import type { TaskAssignment } from './types';

const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const longDate = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });
export const taskMastheadDate = longDate.format(new Date(demoDate)).replace(/^./u, (letter) => letter.toLocaleUpperCase('ru'));

export const formatTaskDate = (date: string) => {
  const time = new Date(date);
  return Number.isFinite(time.valueOf()) ? shortDate.format(time) : '—';
};

const dayAndMonth = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
export const longTaskDate = (date: string) => {
  const parsed = new Date(date);
  return Number.isFinite(parsed.valueOf()) ? dayAndMonth.format(parsed) : '';
};

export const upcomingTasks = (assignments: readonly TaskAssignment[]) => assignments
  .filter(({ status, dueDate }) => (status === 'published' || status === 'inProgress') && dueDate >= demoDate)
  .sort((first, second) => first.dueDate.localeCompare(second.dueDate));
