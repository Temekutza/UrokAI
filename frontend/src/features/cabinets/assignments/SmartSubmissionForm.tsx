import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { removeSubmissionAttachment } from '../../../shared/backend';
import { createId } from '../../../shared/createId';
import { OutlineIcon } from '../../../shared/OutlineIcon';
import { VoiceField } from '../../../shared/VoiceButton';
import { DocumentCamera } from './DocumentCamera';
import { submitStudentWork } from './mockSubmissionAdapter';
import { PageEditor } from './PageEditor';
import {
  fileKey,
  fileProblem,
  formatFileSize,
  submissionAccept,
  submissionHint,
  submissionLimits,
  submissionProblem,
} from './submissionConfig';
import {
  prepareSubmissionPage,
  releasePreparedPage,
  type PreparedPage,
  type SubmissionSource,
} from './submissionImage';
import styles from './StudentAssignmentsPage.module.css';
import cabinet from '../Cabinet.module.css';

export function SubmissionForm({ userId, assignmentId, afterAttemptId, busy, onBusy, onCancel, onSuccess }: {
  userId: string;
  assignmentId: string;
  afterAttemptId: string | undefined;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onCancel: () => void;
  onSuccess: () => void;
}) {
  const [pages, setPages] = useState<PreparedPage[]>([]);
  const [comment, setComment] = useState('');
  const [issues, setIssues] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [sourceOpen, setSourceOpen] = useState(true);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [editor, setEditor] = useState<{ file: File; sourceType: SubmissionSource; page?: PreparedPage }>();
  const [pending, setPending] = useState<{ file: File; sourceType: SubmissionSource }[]>([]);
  const [draftId, setDraftId] = useState('');
  const [draftKey] = useState(() => createId());
  const locked = useRef(false);
  const galleryInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const aborter = useRef<AbortController>(null);
  const pagesRef = useRef(pages);

  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);
  useEffect(() => () => {
    aborter.current?.abort();
    pagesRef.current.forEach(releasePreparedPage);
  }, []);
  useEffect(() => {
    if (!editor && pending.length) {
      setEditor(pending[0]);
      setPending((current) => current.slice(1));
    }
  }, [editor, pending]);

  const selectFiles = async (selected: FileList | null, sourceType: SubmissionSource) => {
    if (!selected?.length) return;
    const acceptedKeys = new Set(pages.map((page) => fileKey(page.sourceFile)));
    const images: { file: File; sourceType: SubmissionSource }[] = [];
    const rejected: string[] = [];
    let size = pages.reduce((total, page) => total + page.file.size, 0);
    for (const file of [...selected].slice(0, Math.max(0, 8 - pages.length))) {
      const issue = fileProblem(file);
      if (issue) rejected.push(file.name + ' · ' + issue);
      else if (acceptedKeys.has(fileKey(file))) rejected.push(file.name + ' · файл уже добавлен');
      else if (size + file.size > submissionLimits.total) rejected.push(file.name + ' · общий размер больше 60 МБ');
      else {
        acceptedKeys.add(fileKey(file));
        size += file.size;
        if (file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf') {
          try {
            const page = await prepareSubmissionPage(file, sourceType);
            setPages((current) => [...current, page]);
          } catch (reason) {
            rejected.push(file.name + ' · ' + (reason instanceof Error ? reason.message : 'файл не прочитан'));
          }
        } else {
          images.push({ file, sourceType });
        }
      }
    }
    if (selected.length + pages.length > 8) rejected.push('Можно добавить не больше 8 файлов.');
    setPending((current) => [...current, ...images]);
    setIssues(rejected);
    setError('');
    setSourceOpen(false);
  };

  const send = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (locked.current) return;
    const problem = submissionProblem(pages.map((page) => page.file), comment);
    if (problem) {
      setError(problem);
      return;
    }
    locked.current = true;
    onBusy(true);
    setError('');
    aborter.current = new AbortController();
    try {
      await submitStudentWork({
        userId,
        assignmentId,
        afterAttemptId,
        pages,
        comment,
        ...(draftId ? { draftId } : {}),
        draftKey,
        signal: aborter.current.signal,
        onDraft: setDraftId,
        onPage: (clientId, changes) => setPages((current) => current.map((page) => (
          page.clientId === clientId ? { ...page, ...changes } : page
        ))),
      });
      onSuccess();
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) {
        setError(reason instanceof Error ? reason.message : 'Не удалось сдать работу. Попробуйте ещё раз.');
      }
    } finally {
      aborter.current = null;
      locked.current = false;
      onBusy(false);
    }
  };

  const replacePage = (prepared: PreparedPage) => {
    const previous = editor?.page;
    if (previous) {
      releasePreparedPage(previous);
      setPages((current) => current.map((page) => page.clientId === previous.clientId ? prepared : page));
    } else {
      setPages((current) => [...current, prepared]);
    }
    setEditor(undefined);
  };

  const removePage = async (page: PreparedPage) => {
    if (busy) return;
    if (draftId && page.serverId) {
      try {
        await removeSubmissionAttachment(draftId, page.serverId);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Страницу не удалось удалить.');
        return;
      }
    }
    releasePreparedPage(page);
    setPages((current) => current.filter((item) => item.clientId !== page.clientId));
    setError('');
  };

  const editPage = async (original: PreparedPage) => {
    let page = original;
    if (draftId && page.serverId) {
      try {
        await removeSubmissionAttachment(draftId, page.serverId);
        page = { ...page, serverId: undefined, progress: 0, status: 'ready', error: undefined };
        setPages((current) => current.map((item) => item.clientId === page.clientId ? page : item));
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Страницу не удалось изменить.');
        return;
      }
    }
    setEditor({ file: page.sourceFile, sourceType: page.sourceType, page });
  };

  const movePage = (index: number, direction: -1 | 1) => {
    setPages((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const currentPage = next[index];
      const targetPage = next[target];
      if (!currentPage || !targetPage) return current;
      next[index] = targetPage;
      next[target] = currentPage;
      return next;
    });
  };

  const overallProgress = useMemo(() => {
    if (!pages.length || !pages.some((page) => page.status === 'uploading' || page.status === 'uploaded')) return 0;
    return Math.round(pages.reduce((total, page) => total + page.progress, 0) / pages.length);
  }, [pages]);

  return <form className={styles.submission} onSubmit={send} aria-busy={busy}>
    <div className={styles.submission__add}>
      <strong className={styles.submission__label}>Страницы работы</strong>
      <button type="button" className={cabinet.button} disabled={busy || pages.length >= 8} onClick={() => setSourceOpen(true)}>
        <OutlineIcon name="plus" size={18} /> {pages.length ? 'Добавить страницу' : 'Добавить работу'}
      </button>
      <small id="submission-file-hint">{submissionHint} Можно добавить несколько страниц.</small>
    </div>
    <input ref={galleryInput} hidden type="file" multiple accept="image/*" disabled={busy}
      onChange={(event) => {
        void selectFiles(event.currentTarget.files, 'gallery');
        event.currentTarget.value = '';
      }} />
    <input ref={fileInput} hidden type="file" multiple accept={submissionAccept} disabled={busy}
      onChange={(event) => {
        void selectFiles(event.currentTarget.files, 'files');
        event.currentTarget.value = '';
      }} />
    {!!issues.length && <ul className={styles.submission__issues} role="alert">
      {issues.map((issue, index) => <li key={index}>{issue}</li>)}
    </ul>}
    {!!pages.length && <ol className={styles.pages} aria-label="Страницы работы">
      {pages.map((page, index) => <li key={page.clientId} data-status={page.status}>
        <div className={styles.pages__preview}>
          {page.file.type === 'application/pdf'
            ? <OutlineIcon name="pdf" size={30} />
            : <img src={page.previewUrl} alt="" />}
          <b>{index + 1}</b>
        </div>
        <div className={styles.pages__copy}>
          <strong>{page.file.name}</strong>
          <small>{formatFileSize(page.file.size)}
            {page.originalBytes !== page.file.size && ` · было ${formatFileSize(page.originalBytes)}`}
          </small>
          {!!page.warnings.length && <span className={styles.pages__warning}>{page.warnings[0]}</span>}
          {page.status === 'uploading' && <progress max="100" value={page.progress} aria-label={`Загрузка страницы ${index + 1}`} />}
          {page.status === 'uploaded' && <span className={styles.pages__ok}>Загружено</span>}
          {page.error && <span className={styles.pages__error}>{page.error}</span>}
        </div>
        <div className={styles.pages__actions}>
          <button type="button" disabled={busy || index === 0} onClick={() => movePage(index, -1)}
            aria-label={`Поднять страницу ${index + 1}`}><OutlineIcon name="up" size={17} /></button>
          <button type="button" disabled={busy || index === pages.length - 1} onClick={() => movePage(index, 1)}
            aria-label={`Опустить страницу ${index + 1}`}><OutlineIcon name="down" size={17} /></button>
          {page.file.type !== 'application/pdf' && <button type="button" disabled={busy}
            onClick={() => void editPage(page)} aria-label={`Изменить страницу ${index + 1}`}>
            <OutlineIcon name="pencil" size={17} />
          </button>}
          <button type="button" disabled={busy} onClick={() => void removePage(page)}
            aria-label={`Удалить страницу ${index + 1}`}><OutlineIcon name="trash" size={17} /></button>
        </div>
      </li>)}
    </ol>}
    <label className={styles.submission__label}>Комментарий <small>(необязательно)</small>
      <VoiceField>
        <textarea rows={3} maxLength={submissionLimits.commentLength} value={comment} disabled={busy}
          onChange={(event) => setComment(event.currentTarget.value)} placeholder="Что важно знать о вашей работе?" />
      </VoiceField>
    </label>
    {!!overallProgress && busy && <p className={styles.submission__progress} role="status">Загрузка — {overallProgress}%</p>}
    {error && <p className={styles.submission__issues} id="submission-error" role="alert">{error}</p>}
    <div className={styles.submission__actions}>
      <button type="button" className={cabinet.button} onClick={() => {
        if (busy) aborter.current?.abort();
        else onCancel();
      }}>{busy ? 'Отменить загрузку' : 'Отмена'}</button>
      <button type="submit" className={cabinet.button} disabled={busy} data-variant="primary">
        <OutlineIcon name="send" size={18} />
        {busy ? `Загрузка — ${overallProgress}%` : pages.some((page) => page.status === 'error') ? 'Повторить' : 'Отправить'}
      </button>
    </div>
    {sourceOpen && !busy && <div className={styles.sourceSheet} role="dialog" aria-modal="true" aria-labelledby="source-title">
      <button type="button" className={styles.sourceSheet__backdrop} aria-label="Закрыть выбор" onClick={() => setSourceOpen(false)} />
      <div className={styles.sourceSheet__panel}>
        <div className={styles.sourceSheet__heading}>
          <div><strong id="source-title">Как добавить работу?</strong><small>Можно добавить несколько страниц</small></div>
          <button type="button" onClick={() => setSourceOpen(false)} aria-label="Закрыть"><OutlineIcon name="close" size={22} /></button>
        </div>
        <button type="button" onClick={() => {
          setSourceOpen(false);
          setCameraOpen(true);
        }}><span aria-hidden="true">📷</span><span><strong>Сфотографировать</strong><small>Сканер с направляющей рамкой</small></span>
          <OutlineIcon name="chevron" size={19} /></button>
        <button type="button" onClick={() => galleryInput.current?.click()}>
          <span aria-hidden="true">🖼️</span><span><strong>Выбрать из галереи</strong><small>Одна или несколько фотографий</small></span>
          <OutlineIcon name="chevron" size={19} />
        </button>
        <button type="button" onClick={() => fileInput.current?.click()}>
          <OutlineIcon name="folder" size={24} /><span><strong>Выбрать файл</strong><small>JPG, PNG, WebP или PDF</small></span>
          <OutlineIcon name="chevron" size={19} />
        </button>
      </div>
    </div>}
    {cameraOpen && <DocumentCamera pageCount={pages.length} onClose={() => setCameraOpen(false)}
      onGallery={(selected) => {
        setCameraOpen(false);
        void selectFiles(selected, 'gallery');
      }}
      onCapture={(file) => {
        setCameraOpen(false);
        setEditor({ file, sourceType: 'camera' });
      }} />}
    {editor && <PageEditor file={editor.file} sourceType={editor.sourceType}
      {...(editor.page ? { clientId: editor.page.clientId, initial: editor.page.adjustments } : {})}
      onCancel={() => setEditor(undefined)} onConfirm={replacePage} />}
  </form>;
}
