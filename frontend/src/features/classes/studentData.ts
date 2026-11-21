import { textMatches } from '../../shared/fuzzySearch';
import type { ReviewWork } from '../review/types';
import type { ClassStudent, StudentFilter, StudentName, StudentSort } from './types';

const locale = 'ru-RU';
const plural = new Intl.PluralRules(locale);
const collator = new Intl.Collator(locale, { sensitivity: 'base' });

export const studentName = ({ firstName, lastName }: StudentName) => `${firstName} ${lastName}`;
export const cleanStudentName = (text: string) => text.normalize().trim().replace(/\s+/gu, ' ');
export const validStudentName = (text: string) => text.length <= 64 && /^\p{L}[\p{L}\p{M}]*(?:[ '\u2019-]\p{L}[\p{L}\p{M}]*)*$/u.test(text);
export const studentNameKey = (name: StudentName) => normalize(studentName(name));
const normalize = (text: string) => text.toLocaleLowerCase(locale).replace(/ё/gu, 'е').replace(/\s+/gu, ' ').trim();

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

const sorters: Record<StudentSort, (a: ClassStudent, b: ClassStudent) => number> = {
  name: (a, b) => collator.compare(a.lastName, b.lastName) || collator.compare(a.firstName, b.firstName),
  progress: (a, b) => b.progress - a.progress,
};

export const findClassStudents = (students: readonly ClassStudent[], query: string, filter: StudentFilter, sort: StudentSort) => {
  return students.filter((student) => {
    if (student.archived !== (filter === 'archived')) return false;
    if (filter === 'review' && student.pending === 0) return false;
    return textMatches(query, studentName(student));
  }).sort(sorters[sort]);
};
