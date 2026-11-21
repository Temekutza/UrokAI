import {
  createSubmissionDraft,
  finalizeSubmission,
  updateSubmissionDraft,
  uploadSubmissionAttachment,
  type StoredSubmission,
} from '../../../shared/backend';
import { readWorkspace, saveWorkspace } from '../../sections/workspaceStore';
import { submissionAttempt, workFromSubmission } from '../../review/storedWork';
import { assignmentsForStudent, attemptsFor, isOverdue, reviewForAttempt, studentForUser } from '../schoolData';
import { createId } from '../../../shared/createId';
import { submissionProblem } from './submissionConfig';
import { defaultAdjustments, type PreparedPage } from './submissionImage';

type Input = {
  userId: string;
  assignmentId: string;
  afterAttemptId: string | undefined;
  pages: readonly PreparedPage[];
  comment: string;
  draftId?: string;
  draftKey: string;
  signal?: AbortSignal;
  onDraft: (id: string) => void;
  onPage: (clientId: string, changes: Partial<PreparedPage>) => void;
};

export async function submitStudentWork({
  userId,
  assignmentId,
  afterAttemptId,
  pages,
  comment,
  draftId,
  draftKey,
  signal,
  onDraft,
  onPage,
}: Input): Promise<StoredSubmission> {
  const files = pages.map((page) => page.file);
  const issue = submissionProblem(files, comment);
  if (issue) throw new Error(issue);
  const workspace = readWorkspace();
  const student = studentForUser(userId);
  const assignment = student && assignmentsForStudent(workspace, student).find(({ id }) => id === assignmentId);
  if (!student || !assignment || assignment.archived) throw new Error('Сдача по этому заданию недоступна.');
  const [latest] = attemptsFor(workspace, student.id, assignment);
  if (latest?.id !== afterAttemptId || (latest && reviewForAttempt(workspace, latest).state !== 'revision')) {
    throw new Error('Работа уже сдана. Откройте историю попыток.');
  }
  const draft = draftId
    ? { id: draftId }
    : await createSubmissionDraft(assignmentId, comment.trim(), draftKey);
  onDraft(draft.id);
  const serverIds = new Map<string, number>();
  for (const page of pages) {
    if (page.serverId) {
      serverIds.set(page.clientId, page.serverId);
      continue;
    }
    onPage(page.clientId, { status: 'uploading', progress: 0, error: undefined });
    try {
      const stored = await uploadSubmissionAttachment(
        draft.id,
        {
          file: page.file,
          clientId: page.clientId,
          pageOrder: pages.indexOf(page) + 1,
          sourceType: page.sourceType,
          ...(page.width !== undefined ? { width: page.width } : {}),
          ...(page.height !== undefined ? { height: page.height } : {}),
          qualityWarnings: page.warnings,
          transform: {
            rotation: page.adjustments.rotation,
            cropPercent: page.adjustments.crop,
            enhancement: page.adjustments.mode,
            sourceBytes: page.originalBytes,
            uploadedBytes: page.file.size,
            coordinateSpace: 'uploaded-source',
          },
        },
        (progress) => onPage(page.clientId, { progress, status: 'uploading' }),
        signal,
      );
      serverIds.set(page.clientId, stored.id);
      onPage(page.clientId, { serverId: stored.id, progress: 100, status: 'uploaded', error: undefined });
    } catch (error) {
      onPage(page.clientId, {
        status: 'error',
        error: error instanceof Error ? error.message : 'Страницу не удалось загрузить',
      });
      throw error;
    }
  }
  await updateSubmissionDraft(
    draft.id,
    comment.trim(),
    pages.map((page) => serverIds.get(page.clientId)).filter((id): id is number => id !== undefined),
  );
  const saved = await finalizeSubmission(draft.id);
  const work = workFromSubmission({ ...saved, teacherId: assignment.teacherId });
  const attempt = submissionAttempt(work);
  if (!attempt) throw new Error('Работу не удалось привязать к заданию.');
  attempt.late = isOverdue(assignment);
  attempt.comment = comment.trim();
  attempt.attachments = pages.map((page) => ({
    id: String(serverIds.get(page.clientId) ?? page.clientId),
    name: page.file.name,
    size: page.file.size,
    file: page.file,
  }));
  saveWorkspace((current) => ({
    ...current,
    submissions: [attempt, ...current.submissions.filter(({ id }) => id !== attempt.id)],
    reviews: [work, ...current.reviews.filter(({ id }) => id !== work.id)],
    students: current.students.map((item) => item.id === student.id ? { ...item, lastActivity: attempt.submittedAt } : item),
  }));
  return saved;
}

export async function submitDemoWork({
  userId,
  assignmentId,
  afterAttemptId,
  files,
  comment,
}: {
  userId: string;
  assignmentId: string;
  afterAttemptId: string | undefined;
  files: readonly File[];
  comment: string;
}) {
  const pages: PreparedPage[] = files.map((file) => ({
    clientId: createId(),
    sourceFile: file,
    file,
    sourceType: 'files',
    previewUrl: URL.createObjectURL(file),
    warnings: [],
    adjustments: defaultAdjustments(),
    originalBytes: file.size,
    progress: 0,
    status: 'ready',
  }));
  try {
    return await submitStudentWork({
      userId,
      assignmentId,
      afterAttemptId,
      pages,
      comment,
      draftKey: createId(),
      onDraft: () => undefined,
      onPage: () => undefined,
    });
  } finally {
    pages.forEach((page) => URL.revokeObjectURL(page.previewUrl));
  }
}
