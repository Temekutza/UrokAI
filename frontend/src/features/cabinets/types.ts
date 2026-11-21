import type { User } from '../../app/demoAccounts';
import type { Grade as Mark } from '../review/types';

export interface ParentStudentRelation { parentId: string; studentId: string }
export interface Student { id: string; userId: string; classId: string; name: string }
export type Teacher = User<'teacher'>;
export interface SchoolClass { id: string; name: string }
export interface Subject { id: string; name: string }
export interface TeachingAssignment { teacherId: string; classId: string; subjectId: string }

export const quarters = ['first', 'second', 'third', 'fourth'] as const;
export type Quarter = (typeof quarters)[number];
export interface Grade {
  id: string;
  studentId: string;
  subjectId: string;
  teacherId: string;
  date: string;
  period: Quarter;
  label: string;
  value: Mark;
}

export interface Assignment {
  id: string;
  subjectId: string;
  teacherId: string;
  title: string;
  description: string;
  dueDate: string;
  criteria?: readonly string[];
  archived?: boolean;
}

export type AssignmentRecipient =
  | { assignmentId: string; type: 'student'; studentId: string }
  | { assignmentId: string; type: 'class'; classId: string };

export interface SubmissionAttachment { id: string; name: string; size: number; file?: File; url?: string }
export type SubmissionReview =
  | { state: 'submitted' | 'checking' }
  | { state: 'revision'; comment: string }
  | { state: 'reviewed'; grade: Mark; comment: string };

export interface Submission {
  id: string;
  assignmentId: string;
  studentId: string;
  teacherId: string;
  submittedAt: string;
  late: boolean;
  comment: string;
  attachments: readonly SubmissionAttachment[];
  review: SubmissionReview;
}

