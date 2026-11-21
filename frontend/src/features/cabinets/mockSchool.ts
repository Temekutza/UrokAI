import { defaultDemoStudent, demoStudentAccounts, demoTeacher } from '../../app/demoAccounts';
import { classByGrade, schoolClassList, subjects as curriculum } from '../sections/school';
import type {
  Assignment, AssignmentRecipient, Grade, ParentStudentRelation, SchoolClass,
  Student, Subject, Submission, Teacher, TeachingAssignment,
} from './types';

export const schoolClasses: readonly SchoolClass[] = schoolClassList.map(({ id, name }) => ({ id, name }));

export const schoolStudents: readonly Student[] = demoStudentAccounts.map(({ id: userId, studentId: id, name, classId }) => ({
  id, userId, name, classId,
}));

export const parentStudents: readonly ParentStudentRelation[] = [];

export const schoolTeachers: readonly Teacher[] = [demoTeacher];

const subjectIds = {
  'Русский язык': 'russian',
  'Математика': 'math',
  'Литературное чтение': 'reading',
  'Окружающий мир': 'world',
  'Английский язык': 'english',
  'История': 'history',
  'География': 'geography',
  'Биология': 'biology',
  'Физика': 'physics',
  'ИЗО': 'art',
} as const satisfies Record<(typeof curriculum)[number]['name'], string>;

export const schoolSubjects: readonly Subject[] = curriculum.map(({ name }) => ({ id: subjectIds[name], name }));

const studentGrade = classByGrade(Number(defaultDemoStudent.classId.replace('grade-', ''))).grade;
export const teachingAssignments: readonly TeachingAssignment[] = curriculum
  .filter(({ from, to }) => studentGrade >= from && studentGrade <= to)
  .map(({ name }) => ({ classId: defaultDemoStudent.classId, subjectId: subjectIds[name], teacherId: demoTeacher.id }));

export const schoolGrades: readonly Grade[] = [];
export const schoolAssignments: readonly Assignment[] = [];
export const schoolRecipients: readonly AssignmentRecipient[] = [];
export const initialSubmissions: readonly Submission[] = [];
