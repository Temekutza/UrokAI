import { textMatches } from '../../shared/fuzzySearch';
import type { ReviewWork } from '../review/types';
import { classDemoDay } from './mockStudents';
import type { ClassStudent, StudentFilter, StudentName, StudentSort } from './types';

const locale = 'ru-RU';
const timezone = 'Europe/Moscow';
const dates = new Intl.DateTimeFormat('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: timezone });
const times = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: timezone });
const labels = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' });
const plural = new Intl.PluralRules(locale);
const collator = new Intl.Collator(locale, { sensitivity: 'base' });

export const studentName = ({ firstName, lastName }: StudentName) => `${firstName} ${lastName}`;
export const cleanStudentName = (text: string) => text.normalize().trim().replace(/\s+/gu, ' ');
export const validStudentName = (text: string) => text.length <= 64 && /^\p{L}[\p{L}\p{M}]*(?:[ '\u2019-]\p{L}[\p{L}\p{M}]*)*$/u.test(text);
export const studentNameKey = (name: StudentName) => normalize(studentName(name));
const normalize = (text: string) => text.toLocaleLowerCase(locale).replace(/ё/gu, 'е').replace(/\s+/gu, ' ').trim();

export const formatActivity = (value: string | null) => {
  if (!value) return 'Пока нет';
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return 'Пока нет';
  const date = dates.format(time);
  const day = date === classDemoDay ? 'сегодня' : date === '2026-11-19' ? 'вчера' : labels.format(new Date(date));
  return `${day} в ${times.format(time)}`;
};

export const pluralWord = (count: number, one: string, few: string, many: string) => {
  const form = plural.select(count);
  return form === 'one' ? one : form === 'few' ? few : many;
};

export const studentCount = (count: number) => `${count} ${pluralWord(count, 'ученик', 'ученика', 'учеников')}`;

export const classRoster = (students: readonly ClassStudent[], classId: string, reviews: readonly ReviewWork[]) => {
  return students.filter((student) => student.classId === classId).map((student) => {
    const works = reviews.filter(({ studentId, id }) => studentId === student.id || id === student.reviewId);
    return { ...student, pending: works.filter(({ status }) => status === 'pending').length,
      completed: student.completed + works.filter(({ status }) => status === 'completed').length };
  });
};

const activity = (student: ClassStudent) => student.lastActivity ? Date.parse(student.lastActivity) || 0 : 0;
const sorters: Record<StudentSort, (a: ClassStudent, b: ClassStudent) => number> = {
  name: (a, b) => collator.compare(a.lastName, b.lastName) || collator.compare(a.firstName, b.firstName),
  progress: (a, b) => b.progress - a.progress,
  activity: (a, b) => activity(b) - activity(a),
};

export const findClassStudents = (students: readonly ClassStudent[], query: string, filter: StudentFilter, sort: StudentSort) => {
  return students.filter((student) => {
    if (student.archived !== (filter === 'archived')) return false;
    if (filter === 'review' && student.pending === 0) return false;
    if (filter === 'inactive' && student.lastActivity) return false;
    return textMatches(query, studentName(student));
  }).sort(sorters[sort]);
};
