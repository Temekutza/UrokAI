import { demoDate } from '../../shared/demoDate';
import { demoTeacher } from '../../app/demoAccounts';
import type { Workspace } from '../sections/types';
import type { ReviewWork } from '../review/types';
import { parentStudents, schoolAssignments, schoolAttendance, schoolClasses, schoolGrades, schoolRecipients, schoolStudents, schoolSubjects, schoolTeachers } from './mockSchool';
import type { Assignment, Grade, Quarter, Student, Submission, SubmissionReview } from './types';

export const studentForUser = (userId: string) => schoolStudents.find((student) => student.userId === userId);

export const childrenForParent = (parentId: string) => parentStudents.filter((relation) => relation.parentId === parentId)
  .flatMap(({ studentId }) => schoolStudents.filter(({ id }) => id === studentId));

export const classForStudent = (student: Student) => schoolClasses.find(({ id }) => id === student.classId)?.name ?? '';

export const subjectName = (subjectId: string) => schoolSubjects.find(({ id }) => id === subjectId)?.name
  ?? subjectId.replace(/^subject:/u, '');

export const teacherName = (teacherId: string) => schoolTeachers.find(({ id }) => id === teacherId)?.name ?? 'Учитель';

export const schoolMonth = demoDate.slice(0, 7);
export const schoolQuarter: Quarter = Number(demoDate.slice(5, 7)) >= 11 ? 'second' : 'first';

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
      && attempt.assignmentId === assignment.id && attempt.teacherId === assignment.teacherId).reverse();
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

export function gradesFor(workspace: Workspace, student: Student, quarter: Quarter): Grade[] {
  const grades = schoolGrades.filter((record) => record.studentId === student.id && record.period === quarter);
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

export const attendanceFor = (studentId: string, month: string) => schoolAttendance
  .filter((record) => record.studentId === studentId && record.date.startsWith(month + '-'))
  .sort((a, b) => b.date.localeCompare(a.date));

