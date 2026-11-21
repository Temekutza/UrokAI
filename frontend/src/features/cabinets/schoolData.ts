import { demoDate } from '../../shared/demoDate';
import { demoTeacher } from '../../app/demoAccounts';
import type { StoredGrade } from '../../shared/backend';
import type { Workspace } from '../sections/types';
import type { ReviewWork } from '../review/types';
import { parentStudents, schoolAssignments, schoolClasses, schoolGrades, schoolRecipients, schoolStudents, schoolSubjects, schoolTeachers } from './mockSchool';
import { quarters, type Assignment, type Grade, type Quarter, type Student, type Submission, type SubmissionReview } from './types';

export const studentForUser = (userId: string) => schoolStudents.find((student) => student.userId === userId);

export const childrenForParent = (parentId: string) => parentStudents.filter((relation) => relation.parentId === parentId)
  .flatMap(({ studentId }) => schoolStudents.filter(({ id }) => id === studentId));

export const classForStudent = (student: Student) => schoolClasses.find(({ id }) => id === student.classId)?.name ?? '';

export const subjectName = (subjectId: string) => schoolSubjects.find(({ id }) => id === subjectId)?.name
  ?? subjectId.replace(/^subject:/u, '');

export const teacherName = (teacherId: string) => schoolTeachers.find(({ id }) => id === teacherId)?.name ?? 'Учитель';

const quarterByMonth = (month: number): Quarter => {
  if (month === 9 || month === 10) return 'first';
  if (month === 11 || month === 12) return 'second';
  if (month >= 1 && month <= 3) return 'third';
  return 'fourth';
};

export const quarterLabels: Record<Quarter, string> = {
  first: '1-я четверть',
  second: '2-я четверть',
  third: '3-я четверть',
  fourth: '4-я четверть',
};

export const schoolQuarter: Quarter = quarterByMonth(Number(demoDate.slice(5, 7)));

export const isQuarter = (value: string | null): value is Quarter => quarters.some((quarter) => quarter === value);

export const teacherMayReview = (work: ReviewWork) => !work.teacherId || work.teacherId === demoTeacher.id;

export function assignmentsForStudent(workspace: Workspace, student: Student): Assignment[] {
  const assignments = schoolAssignments.filter((assignment) => schoolRecipients.some((recipient) => recipient.assignmentId === assignment.id
    && (recipient.type === 'class' ? recipient.classId === student.classId : recipient.studentId === student.id)));

  for (const task of workspace.assignments) {
    const classId = task.classId ?? workspace.classes.find(({ name }) => name === task.className)?.id;
    if (classId !== student.classId || task.status === 'draft') continue;
    const archived = task.status === 'completed';
    if (archived && !workspace.submissions.some(({ assignmentId, studentId }) => assignmentId === task.id && studentId === student.id)) continue;
    const subjectId = schoolSubjects.find(({ name }) => name === task.subject)?.id ?? 'subject:' + (task.subject || 'Без предмета');
    assignments.push({
      id: task.id, subjectId, teacherId: task.teacherId ?? demoTeacher.id, title: task.title, description: task.description,
      dueDate: task.dueDate, archived, ...(task.criteria && { criteria: task.criteria }),
    });
  }
  return assignments;
}

export function attemptsFor(workspace: Workspace, studentId: string, assignment: Assignment) {
  return workspace.submissions.filter((attempt) => attempt.studentId === studentId
    && attempt.assignmentId === assignment.id && attempt.teacherId === assignment.teacherId);
}

export function reviewForAttempt(workspace: Workspace, attempt: Submission): SubmissionReview {
  const work = workspace.reviews.find((entry) => entry.submissionId === attempt.id && entry.studentId === attempt.studentId
    && entry.teacherId === attempt.teacherId && entry.assignmentId === attempt.assignmentId);
  if (!work) return attempt.review;
  if (work.status === 'completed' && work.grade !== null) return { state: 'reviewed', grade: work.grade, comment: work.comment };
  if (work.status === 'recheck') return { state: 'revision', comment: work.comment };
  return { state: work.draftSaved ? 'checking' : 'submitted' };
}

export type AssignmentStatus = 'notStarted' | 'overdue' | SubmissionReview['state'];

export const assignmentStatuses: Record<AssignmentStatus, string> = {
  notStarted: 'Не начато', submitted: 'Сдано', checking: 'На проверке', reviewed: 'Проверено',
  revision: 'Требует доработки', overdue: 'Просрочено',
};

export const isOverdue = (assignment: Assignment) => Boolean(assignment.dueDate && assignment.dueDate < demoDate);

export function studentAssignmentStatus(workspace: Workspace, studentId: string, assignment: Assignment): AssignmentStatus {
  const [latest] = attemptsFor(workspace, studentId, assignment);
  return latest ? reviewForAttempt(workspace, latest).state : isOverdue(assignment) ? 'overdue' : 'notStarted';
}

const periodOf = (date: string): Quarter => quarterByMonth(Number(date.slice(5, 7)));

export function gradeFromStored(item: StoredGrade): Grade | null {
  if (!item.studentId || item.grade < 1 || item.grade > 5) return null;
  const raw = (item.gradedAt || demoDate).slice(0, 10);
  const date = raw > demoDate ? demoDate : raw;
  const subjectId = schoolSubjects.find(({ name }) => name === item.subject)?.id ?? 'subject:' + (item.subject || 'Работа');
  return {
    id: item.id, studentId: item.studentId, subjectId, teacherId: item.teacherId || demoTeacher.id,
    period: periodOf(date), date, label: item.title || 'Работа', value: item.grade,
  };
}

export function journalGradeFromWork(work: ReviewWork): Grade | null {
  if (work.status !== 'completed' || work.grade === null || !work.studentId) return null;
  const raw = (work.receivedAt ?? new Date().toISOString()).slice(0, 10);
  const date = raw > demoDate ? demoDate : raw;
  const subjectId = schoolSubjects.find(({ name }) => name === work.subject)?.id ?? 'subject:' + (work.subject || 'Работа');
  return {
    id: work.id, studentId: work.studentId, subjectId, teacherId: work.teacherId ?? demoTeacher.id,
    period: periodOf(date), date, label: work.title, value: work.grade,
  };
}

export function withJournalGrade(grades: readonly Grade[], work: ReviewWork): Grade[] {
  const next = grades.filter((record) => record.id !== work.id);
  const record = journalGradeFromWork(work);
  return record ? [...next, record] : next;
}

export function gradesFor(workspace: Workspace, student: Student, quarter: Quarter): Grade[] {
  const grades = schoolGrades.filter((record) => record.studentId === student.id && record.period === quarter);
  for (const record of workspace.journalGrades) {
    if (record.studentId === student.id && record.period === quarter && !grades.some(({ id }) => id === record.id)) grades.push(record);
  }
  if (quarter !== schoolQuarter) return grades;
  for (const assignment of assignmentsForStudent(workspace, student)) {
    const [attempt] = attemptsFor(workspace, student.id, assignment);
    if (!attempt) continue;
    const review = reviewForAttempt(workspace, attempt);
    if (review.state === 'reviewed') grades.push({
      id: attempt.id, studentId: student.id, subjectId: assignment.subjectId, teacherId: assignment.teacherId,
      value: review.grade, period: schoolQuarter, date: attempt.submittedAt.slice(0, 10) > demoDate ? demoDate : attempt.submittedAt.slice(0, 10),
      label: assignment.title,
    });
  }
  return grades;
}

