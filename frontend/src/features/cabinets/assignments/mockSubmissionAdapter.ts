import { createId } from '../../../shared/createId';
import { demoTeacher } from '../../../app/demoAccounts';
import { checkCriteria } from '../../review/rubric';
import type { ReviewWork } from '../../review/types';
import { saveWorkspace } from '../../sections/workspaceStore';
import { assignmentsForStudent, attemptsFor, isOverdue, reviewForAttempt, studentForUser, subjectName } from '../schoolData';
import { submissionProblem } from './submissionConfig';
import type { Submission } from '../types';

type Input = {
  userId: string;
  assignmentId: string;
  afterAttemptId: string | undefined;
  files: readonly File[];
  comment: string;
};

export async function submitDemoWork({ userId, assignmentId, afterAttemptId, files, comment }: Input) {
  const issue = submissionProblem(files, comment);
  if (issue) throw new Error(issue);
  await Promise.all(files.map((file) => file.slice(0, 1).arrayBuffer())).catch(() => {
    throw new Error('Один из файлов не удалось прочитать. Выберите файлы повторно.');
  });

  saveWorkspace((workspace) => {
    const student = studentForUser(userId);
    const assignment = student && assignmentsForStudent(workspace, student).find(({ id }) => id === assignmentId);
    if (!student || !assignment || assignment.archived) throw new Error('Сдача по этому заданию недоступна.');
    const [latest] = attemptsFor(workspace, student.id, assignment);
    if (latest?.id !== afterAttemptId || (latest && reviewForAttempt(workspace, latest).state !== 'revision')) {
      throw new Error('Работа уже сдана. Откройте историю попыток.');
    }

    const attempt: Submission = {
      id: createId(), studentId: student.id, assignmentId, teacherId: assignment.teacherId, submittedAt: new Date().toISOString(),
      late: isOverdue(assignment), comment: comment.trim(), review: { state: 'submitted' },
      attachments: files.map((file) => ({ id: createId(), name: file.name, size: file.size, file })),
    };
    const submissions = [...workspace.submissions, attempt];
    if (assignment.teacherId !== demoTeacher.id) return { ...workspace, submissions };

    const scan = files.find((file) => /^image\/(?:jpeg|png|webp|gif)$/u.test(file.type));
    const work: ReviewWork = {
      id: attempt.id, submissionId: attempt.id, teacherId: assignment.teacherId, studentId: student.id, student: student.name,
      title: assignment.title, subject: subjectName(assignment.subjectId), className: workspace.classes.find(({ id }) => id === student.classId)?.name ?? '', assignmentId,
      receivedAt: attempt.submittedAt, answer: attempt.comment, criteria: checkCriteria(assignment.criteria, ''),
      scanUrl: scan ? URL.createObjectURL(scan) : '', comment: '', annotations: [], grade: null, status: 'pending', draftSaved: false,
      attachments: attempt.attachments,
    };
    return { ...workspace, submissions, reviews: [work, ...workspace.reviews],
      students: workspace.students.map((item) => item.id === student.id ? { ...item, lastActivity: attempt.submittedAt } : item) };
  });
}

