import { useEffect, useRef, useState } from 'react';
import { OutlineIcon } from '../../../shared/OutlineIcon';
import { downloadAttachment } from '../../sections/downloadAttachment';
import { useWorkspace } from '../../sections/workspaceStore';
import { longTaskDate } from '../../tasks/taskDates';
import { CabinetDialog } from '../CabinetDialog';
import { attemptsFor, isOverdue, reviewForAttempt, subjectName, teacherName, type AssignmentStatus } from '../schoolData';
import type { Assignment } from '../types';
import { AssignmentBadge } from './AssignmentBadge';
import { SubmissionForm } from './SmartSubmissionForm';
import { formatFileSize } from './submissionConfig';
import styles from './StudentAssignmentsPage.module.css';
import cabinet from '../Cabinet.module.css';

const attemptDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' });

export function AssignmentDetails({ assignment, userId, studentId, status, onClose }: {
  assignment: Assignment; userId: string; studentId: string; status: AssignmentStatus; onClose: () => void;
}) {
  const workspace = useWorkspace();
  const attempts = attemptsFor(workspace, studentId, assignment);
  const latest = attempts[0];
  const latestReview = latest && reviewForAttempt(workspace, latest);
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const action = useRef<HTMLButtonElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const canSubmit = !assignment.archived && (!latestReview || latestReview.state === 'revision');
  const launchLabel = latest ? 'Сдать исправленную работу' : 'Сдать работу';

  useEffect(() => { if (success) result.current?.focus(); }, [success]);

  return <CabinetDialog title={assignment.title} onClose={onClose} busy={busy}>
    <p className={cabinet.dialog__meta}>{subjectName(assignment.subjectId)} · {teacherName(assignment.teacherId)}</p>
    <div className={styles.details__status}>
      <AssignmentBadge status={status} />
      {assignment.dueDate && <span>Сдать до <time dateTime={assignment.dueDate}>{longTaskDate(assignment.dueDate)}</time></span>}
    </div>
    <p className={styles.details__description}>{assignment.description || 'Преподаватель не добавил описание.'}</p>
    {latestReview?.state === 'revision' && <aside className={styles.details__revision}>
      <strong>Преподаватель вернул работу на доработку</strong>
      {latestReview.comment && <p>{latestReview.comment}</p>}
    </aside>}
    {assignment.archived && <p className={cabinet.dialog__meta}>Преподаватель завершил это задание.</p>}
    {success && <p ref={result} tabIndex={-1} className={styles.details__success} role="status">
      Работа отправлена учителю и появится в очереди проверки.
    </p>}
    {canSubmit && (formOpen
      ? <SubmissionForm userId={userId} assignmentId={assignment.id} afterAttemptId={latest?.id} busy={busy} onBusy={setBusy}
          onCancel={() => { setFormOpen(false); requestAnimationFrame(() => action.current?.focus()); }}
          onSuccess={() => { setFormOpen(false); setSuccess(true); }} />
      : <>
        {isOverdue(assignment) && <p className={styles.assignment__late}>Срок прошёл. Работу можно сдать с опозданием.</p>}
        <button ref={action} type="button" className={cabinet.button} data-variant="primary" onClick={() => setFormOpen(true)}>
          <OutlineIcon name="upload" size={19} /> {launchLabel}
        </button>
      </>)}
    {!!attempts.length && <section className={styles.history} aria-labelledby="submission-history-title">
      <h3 id="submission-history-title">История сдачи</h3>
      <ol>
        {attempts.map((attempt, index) => {
          const review = reviewForAttempt(workspace, attempt);
          return <li key={attempt.id} className={styles.history__attempt}>
            <div className={styles.history__heading}>
              <strong>Попытка {attempts.length - index}</strong>
              <AssignmentBadge status={review.state} />
              <time dateTime={attempt.submittedAt}>{attemptDate.format(new Date(attempt.submittedAt))}</time>
              {attempt.late && <small className={styles.assignment__late}>Сдано с опозданием</small>}
            </div>
            {attempt.comment && <p>Ваш комментарий: {attempt.comment}</p>}
            {!!attempt.attachments.length && <ul className={styles.files} aria-label="Файлы попытки">
              {attempt.attachments.map(({ id, name, size, file, url }) => <li key={id}>
                <OutlineIcon name="file" size={18} />
                <span>{name} <small>{formatFileSize(size)}</small></span>
                {file && <button type="button" className={styles.files__action} aria-label={'Скачать ' + name}
                  onClick={() => downloadAttachment(file)}><OutlineIcon name="download" size={18} /></button>}
                {!file && url && <a className={styles.files__action} href={url} download aria-label={'Скачать ' + name}>
                  <OutlineIcon name="download" size={18} />
                </a>}
              </li>)}
            </ul>}
            {review.state === 'reviewed' && <p><strong>Оценка {review.grade}</strong>{review.comment && ' · ' + review.comment}</p>}
            {review.state === 'revision' && index > 0 && review.comment && <p>Комментарий преподавателя: {review.comment}</p>}
          </li>;
        })}
      </ol>
    </section>}
  </CabinetDialog>;
}

