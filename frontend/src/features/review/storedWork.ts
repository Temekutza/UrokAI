import { demoTeacher } from '../../app/demoAccounts';
import { cabinetFileUrl, type StoredSubmission } from '../../shared/backend';
import type { Submission } from '../cabinets/types';
import type { ReviewWork } from './types';

const kindOf = (mediaType: string): 'image' | 'pdf' => mediaType === 'application/pdf' ? 'pdf' : 'image';

export const workFromSubmission = (item: StoredSubmission): ReviewWork => {
  const pages = (item.files ?? []).map((file) => ({
    url: `${cabinetFileUrl(file.id)}?inline=1`,
    kind: kindOf(file.mediaType),
    name: file.name,
  }));
  const attachments = (item.files ?? []).map((file) => ({
    id: String(file.id),
    name: file.name,
    size: file.size,
    url: cabinetFileUrl(file.id),
  }));
  const first = pages[0];
  return {
    id: item.id,
    student: item.student,
    ...(item.studentId ? { studentId: item.studentId } : {}),
    className: item.className,
    title: item.title,
    ...(item.subject ? { subject: item.subject } : {}),
    ...(item.assignmentId ? { assignmentId: item.assignmentId } : {}),
    submissionId: item.id,
    teacherId: item.teacherId || demoTeacher.id,
    ...(item.receivedAt ? { receivedAt: item.receivedAt } : {}),
    ...(item.criteria ? { criteria: item.criteria } : {}),
    grade: item.grade,
    ...(item.suggestedGrade !== undefined ? { suggestedGrade: item.suggestedGrade } : {}),
    ...(item.suggestedReason ? { suggestedReason: item.suggestedReason } : {}),
    ...(item.processingStatus ? { processingStatus: item.processingStatus } : {}),
    status: item.status,
    draftSaved: Boolean(item.draftSaved),
    scanUrl: first?.url ?? '',
    ...(first ? { scanKind: first.kind } : {}),
    ...(pages.length ? { pages } : {}),
    ...(attachments.length ? { attachments } : {}),
    comment: item.comment ?? '',
    annotations: item.annotations ?? [],
  };
};

export const submissionAttempt = (work: ReviewWork): Submission | null => {
  if (!work.studentId || !work.assignmentId) return null;
  return {
    id: work.submissionId ?? work.id,
    studentId: work.studentId,
    assignmentId: work.assignmentId,
    teacherId: work.teacherId ?? demoTeacher.id,
    submittedAt: work.receivedAt ?? new Date().toISOString(),
    late: false,
    comment: work.comment,
    review: { state: 'submitted' },
    attachments: work.attachments ?? [],
  };
};
