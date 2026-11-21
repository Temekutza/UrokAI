import type { SubmissionAttachment } from '../cabinets/types';

export type Grade = 1 | 2 | 3 | 4 | 5;
export type ReviewStatus = 'pending' | 'completed' | 'recheck';
export type ProcessingStatus = 'UPLOADED' | 'RECOGNIZING' | 'VISION_SERVICE_UNAVAILABLE' | 'VISION_TIMEOUT'
  | 'MODEL_NOT_LOADED' | 'RECOGNITION_INVALID_OUTPUT' | 'NEEDS_BETTER_IMAGE'
  | 'NEEDS_HUMAN_REVIEW' | 'DRAFT_READY' | 'FAILED';

export interface Annotation {
  id: string;
  pageId?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  criterionId?: CriterionCheck['id'];
  verificationStatus?: 'VERIFIED_SUGGESTION' | 'UNCERTAIN' | 'REJECTED' | 'TEACHER_CONFIRMED' | 'TEACHER_EDITED';
  status: 'pending' | 'reviewed' | 'accepted' | 'dismissed';
}

export interface CriterionCheck {
  id: string;
  label: string;
  result: 'teacher' | 'match' | 'missing';
  teacherDecision?: 'accepted' | 'rejected';
}

export interface ReviewMetric {
  workId: string;
  subject: string;
  gradeLevel: number;
  recordedAt: string;
  outcome: Exclude<ReviewStatus, 'pending'>;
  teacherGrade: Grade | null;
  assignmentId: string | null;
  criterionLabels: string[];
  checks: { result: CriterionCheck['result']; teacherDecision: CriterionCheck['teacherDecision'] | null }[];
  fragments: Record<Annotation['status'], number>;
  teacherChangedGrade: boolean;
}

export interface ReviewPageFile {
  url: string;
  kind: 'image' | 'pdf';
  name: string;
}

export interface ReviewWork {
  id: string;
  scanKind?: 'image' | 'pdf';
  pages?: readonly ReviewPageFile[];
  teacherId?: string;
  submissionId?: string;
  attachments?: readonly SubmissionAttachment[];
  student: string;
  studentId?: string;
  subject?: string;
  assignmentId?: string;
  receivedAt?: string;
  answer?: string;
  criteria?: CriterionCheck[];
  className: string;
  title: string;
  grade: Grade | null;
  suggestedGrade?: Grade | null;
  suggestedReason?: string;
  processingStatus?: ProcessingStatus;
  status: ReviewStatus;
  draftSaved: boolean;
  scanUrl: string;
  comment: string;
  annotations: Annotation[];
}

export type ReviewDraft = Pick<ReviewWork, 'grade' | 'comment' | 'annotations' | 'criteria' | 'suggestedGrade' | 'suggestedReason' | 'processingStatus'>;
export type ReviewChanges = Partial<ReviewDraft & Pick<ReviewWork, 'status' | 'draftSaved'>>;
