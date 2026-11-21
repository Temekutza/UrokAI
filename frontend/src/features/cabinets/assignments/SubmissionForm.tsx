import { useEffect, useRef, useState, type FormEvent } from 'react';
import { OutlineIcon } from '../../../shared/OutlineIcon';
import { VoiceField } from '../../../shared/VoiceButton';
import { submitDemoWork } from './mockSubmissionAdapter';
import { fileKey, fileProblem, formatFileSize, submissionAccept, submissionHint, submissionLimits, submissionProblem } from './submissionConfig';
import styles from './StudentAssignmentsPage.module.css';
import cabinet from '../Cabinet.module.css';

export function SubmissionForm({ userId, assignmentId, afterAttemptId, busy, onBusy, onCancel, onSuccess }: {
  userId: string; assignmentId: string; afterAttemptId: string | undefined; busy: boolean;
  onBusy: (busy: boolean) => void; onCancel: () => void; onSuccess: () => void;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [comment, setComment] = useState('');
  const [issues, setIssues] = useState<string[]>([]);
  const [error, setError] = useState('');
  const locked = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { input.current?.focus(); }, []);

  const selectFiles = (selected: FileList | null) => {
    if (!selected?.length) return;
    const accepted = [...files];
    const rejected: string[] = [];
    let size = files.reduce((total, file) => total + file.size, 0);
    for (const file of selected) {
      const issue = fileProblem(file);
      if (issue) rejected.push(file.name + ' · ' + issue);
      else if (accepted.some((item) => fileKey(file) === fileKey(item))) rejected.push(file.name + ' · файл уже добавлен');
      else if (size + file.size > submissionLimits.total) rejected.push(file.name + ' · общий размер больше 60 МБ');
      else { accepted.push(file); size += file.size; }
    }
    setFiles(accepted);
    setIssues(rejected);
    setError('');
  };

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (locked.current) return;
    const problem = submissionProblem(files, comment);
    if (problem) {
      setError(problem);
      input.current?.focus();
      return;
    }
    locked.current = true;
    onBusy(true);
    setError('');
    try {
      await submitDemoWork({ userId, assignmentId, afterAttemptId, files, comment });
      onSuccess();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось сдать работу. Попробуйте ещё раз.');
    } finally {
      locked.current = false;
      onBusy(false);
    }
  };

  return <form className={styles.submission} onSubmit={send} aria-busy={busy}>
    <div>
      <label htmlFor="submission-files" className={styles.submission__label}>Прикрепить файлы</label>
      <input ref={input} id="submission-files" type="file" multiple accept={submissionAccept} disabled={busy}
        aria-describedby={'submission-file-hint' + (error ? ' submission-error' : '')} aria-invalid={!!error || undefined}
        onChange={(event) => { selectFiles(event.currentTarget.files); event.currentTarget.value = ''; }} />
      <small id="submission-file-hint">{submissionHint}</small>
    </div>
    {!!issues.length && <ul className={styles.submission__issues} role="alert">{issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>}
    {!!files.length && <ul className={styles.files} aria-label="Выбранные файлы">
      {files.map((file) => <li key={fileKey(file)}>
        <OutlineIcon name="file" size={18} />
        <span>{file.name} <small>{formatFileSize(file.size)}</small></span>
        <button type="button" className={styles.files__action} disabled={busy} aria-label={'Удалить ' + file.name}
          onClick={() => { setFiles((current) => current.filter((item) => item !== file)); setError(''); setIssues([]); }}>
          <OutlineIcon name="close" size={18} />
        </button>
      </li>)}
    </ul>}
    <label className={styles.submission__label}>Комментарий <small>(необязательно)</small>
      <VoiceField>
        <textarea rows={3} maxLength={submissionLimits.commentLength} value={comment} disabled={busy}
          onChange={(event) => setComment(event.currentTarget.value)} placeholder="Что важно знать о вашей работе?" />
      </VoiceField>
    </label>
    <p className={styles.submission__hint}>Деморежим. Отправки доступны в текущем сеансе приложения.</p>
    {error && <p className={styles.submission__issues} id="submission-error" role="alert">{error}</p>}
    <div className={styles.submission__actions}>
      <button type="button" className={cabinet.button} disabled={busy} onClick={onCancel}>Отмена</button>
      <button type="submit" className={cabinet.button} disabled={busy} data-variant="primary">
        <OutlineIcon name="send" size={18} /> {busy ? 'Отправляем…' : 'Отправить'}
      </button>
    </div>
  </form>;
}

