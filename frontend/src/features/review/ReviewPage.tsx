import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DashboardAction } from '../../app/navigation';
import { checkStoredSubmission, checkSubmission } from '../../shared/backend';
import { currentEngine } from '../../shared/engine';
import { useWorkspace } from '../sections/workspaceStore';
import { recommendFromScale } from './gradeScale';
import { ReviewCriteria } from './ReviewCriteria';
import { ReviewQueue, type WorkNav } from './ReviewQueue';
import { ReviewScan } from './ReviewScan';
import { useWorkspaceHotkeys } from './useWorkspaceHotkeys';
import type { CriterionCheck, Grade, ReviewChanges, ReviewDraft, ReviewStatus, ReviewWork } from './types';
import styles from './ReviewPage.module.css';

interface Props {
  queue: readonly ReviewWork[];
  activeId: string;
  edits: Partial<ReviewDraft> | undefined;
  autoAdvance: boolean;
  showAnnotations: boolean;
  onShowAnnotations: (value: boolean) => void;
  focusStudent?: string;
  onWorkChange: (id: string) => void;
  onEdit: (id: string, changes: Partial<ReviewDraft>) => void;
  onUpdate: (id: string, changes: ReviewChanges) => void;
  onAction: (action: DashboardAction) => void;
  onAutoAdvance: (value: boolean) => void;
}

interface Feedback {
  text: string;
  previous?: Pick<ReviewWork, 'id' | 'status' | 'draftSaved' | 'grade' | 'comment' | 'annotations' | 'criteria'>;
}

export const ReviewPage = memo(function ReviewPage({
  queue, activeId, edits, autoAdvance, showAnnotations, focusStudent = '', onShowAnnotations, onWorkChange, onEdit, onUpdate, onAction, onAutoAdvance,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [workNav, setWorkNav] = useState<WorkNav>({ index: 0, total: 0, previousId: null, nextId: null });
  const [feedback, setFeedback] = useState<Feedback>();
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLElement>(null);
  const focusOnChange = useRef(false);
  const checkingRef = useRef(false);
  const gradeEdited = useRef(new Set<string>());
  const autoStarted = useRef(new Set<string>());
  const index = Math.max(0, queue.findIndex(({ id }) => id === activeId));
  const saved = queue[index];
  const { assignments } = useWorkspace();
  const work = useMemo(() => saved && edits ? { ...saved, ...edits } : saved, [edits, saved]);
  const taskType = assignments.find(({ id }) => id === work?.assignmentId)?.type;
  const suggestion = useMemo(() => {
    if (!work?.criteria?.length) return null;
    return recommendFromScale({ criteria: work.criteria, title: work.title, ...(taskType ? { taskType } : {}) });
  }, [taskType, work]);
  const reviewed = useMemo(() => {
    if (!work) return work;
    if (work.processingStatus && work.processingStatus !== 'DRAFT_READY') return work;
    if (
      work.processingStatus === 'DRAFT_READY'
      && (work.suggestedGrade != null || Boolean(work.suggestedReason))
    ) return work;
    if (!suggestion) return { ...work, suggestedGrade: null, suggestedReason: 'У работы нет критериев, оценку по шкале предложить нельзя.' };
    return { ...work, suggestedGrade: suggestion.grade, suggestedReason: suggestion.reason };
  }, [suggestion, work]);
  const nextPending = queue.slice(index + 1).find((item) => item.status === 'pending')
    ?? queue.slice(0, index).find((item) => item.status === 'pending');
  const workId = work?.id;

  useLayoutEffect(() => {
    if (!focusOnChange.current) return;
    viewport.current?.focus();
    focusOnChange.current = false;
  }, [workId]);
  useLayoutEffect(() => {
    if (error) root.current?.querySelector<HTMLElement>('[data-grade-choice]')?.focus();
  }, [error]);

  const reportWorkNav = useCallback((nav: WorkNav) => {
    setWorkNav((current) => current.index === nav.index && current.total === nav.total && current.previousId === nav.previousId && current.nextId === nav.nextId ? current : nav);
  }, []);
  const choose = useCallback((id: string) => {
    setSelectedId(null);
    setError('');
    onWorkChange(id);
  }, [onWorkChange]);

  const edit = useCallback((changes: Partial<ReviewDraft>) => {
    if (!workId) return;
    setError('');
    onEdit(workId, changes);
  }, [onEdit, workId]);
  const settled = saved?.status === 'completed' && saved.grade !== null;
  const setGrade = useCallback((grade: Grade) => {
    if (settled) return;
    if (workId) gradeEdited.current.add(workId);
    edit({ grade });
  }, [edit, settled, workId]);
  const setComment = useCallback((comment: string) => edit({ comment }), [edit]);
  const annotate = useCallback((status: 'accepted' | 'dismissed') => {
    const item = work?.annotations.find(({ id }) => id === selectedId);
    if (!work || !item || work.criteria?.some(({ id }) => id === item.criterionId)) return;
    edit({ annotations: work.annotations.map((annotation) => annotation === item ? { ...annotation, status } : annotation) });
  }, [edit, selectedId, work]);
  const select = useCallback((id: string) => {
    setSelectedId((current) => current === id ? null : id);
  }, []);
  const selectFromScan = useCallback((id: string) => {
    setSelectedId(id);
    root.current?.querySelector<HTMLButtonElement>(`[data-annotation="${CSS.escape(id)}"]`)?.focus();
  }, []);
  const showOnScan = useCallback((id: string) => {
    setSelectedId(id);
    onShowAnnotations(true);
    viewport.current?.focus();
  }, [onShowAnnotations]);
  const changeCriterion = useCallback((id: string, teacherDecision: NonNullable<CriterionCheck['teacherDecision']>) => {
    if (!work?.criteria) return;
    edit({
      criteria: work.criteria.map((item) => item.id === id ? { ...item, teacherDecision } : item),
      annotations: work.annotations.map((item) => item.criterionId === id ? { ...item, status: 'reviewed' } : item),
    });
  }, [edit, work]);

  const finish = useCallback((status: Exclude<ReviewStatus, 'pending'>) => {
    if (!work || !saved) return;
    if (status === 'completed' && work.grade === null) {
      setError('Выберите оценку перед подтверждением.');
      return;
    }
    onUpdate(work.id, { grade: work.grade, comment: work.comment, annotations: work.annotations, ...(work.criteria ? { criteria: work.criteria } : {}), status, draftSaved: false });
    setError('');
    const text = status === 'completed' ? 'Итоговая оценка сохранена'
      : work.submissionId ? 'Работа отмечена как возвращённая на доработку' : 'Работа отправлена на перепроверку';
    const { id, grade, comment, annotations, criteria, draftSaved } = saved;
    const previous = { id, grade, comment, annotations, draftSaved, status: saved.status, ...(criteria ? { criteria } : {}) };
    setFeedback({
      text: autoAdvance && !nextPending ? `${text}. Других непроверенных работ нет.` : text,
      ...(saved.status !== status || saved.draftSaved ? { previous } : {}),
    });
    if (autoAdvance && nextPending) {
      focusOnChange.current = true;
      choose(nextPending.id);
    }
  }, [autoAdvance, choose, nextPending, onUpdate, saved, work]);
  const runCheck = useCallback((announce: boolean) => {
    if (!work || !workId || checkingRef.current) return;
    const id = workId;
    checkingRef.current = true;
    setChecking(true);
    setError('');
    const labels = (work.criteria ?? []).map((item) => item.label);
    const criteria = work.criteria ?? [];
    const answerText = work.answer ?? '';
    if (work.submissionId?.startsWith('srv-')) {
      checkStoredSubmission(work.submissionId)
        .then((result) => {
          const explanations = (result.reviewIssues ?? [])
            .map(({ explanation }) => explanation?.trim())
            .filter((value): value is string => Boolean(value));
          const comment = explanations.join('\n')
            || result.suggestedReason
            || 'Автоматическая проверка не сформировала подтверждённых замечаний.';
          const patch: Partial<ReviewDraft> = {
            comment,
            annotations: result.annotations ?? [],
            suggestedGrade: result.suggestedGrade ?? null,
            suggestedReason: result.suggestedReason ?? '',
            ...(result.processingStatus ? { processingStatus: result.processingStatus } : {}),
          };
          onEdit(id, patch);
          if (announce) {
            setFeedback({ text: result.processingStatus === 'DRAFT_READY'
              ? 'Черновик проверки готов и требует подтверждения.'
              : result.suggestedReason || 'Работа передана на ручную проверку.' });
          }
        })
        .catch((reason: unknown) => {
          autoStarted.current.delete(id);
          setError(reason instanceof Error ? reason.message : 'Проверка сейчас не выполнилась.');
        })
        .finally(() => {
          checkingRef.current = false;
          setChecking(false);
        });
      return;
    }
    const scan = work.scanUrl
      ? fetch(work.scanUrl).then((response) => response.blob()).then((blob) => new File([blob], 'scan.jpg', { type: blob.type || 'image/jpeg' }))
      : Promise.resolve(undefined);
    scan
      .then((file) => checkSubmission(answerText, file, labels, currentEngine()))
      .then((result) => {
        const analysis = [result.title, ...result.items].filter(Boolean).join('\n');
        const comment = analysis
          .split('\n')
          .filter((line) => !/^\s*(?:итоговая\s+)?оценка\b/iu.test(line) && !/^\s*рекоменд\w*\s+оценк/iu.test(line))
          .join('\n')
          .trim() || 'Разбор готов. Итоговую оценку ставит учитель.';
        const suggestion = recommendFromScale({ criteria, title: work.title, ...(taskType ? { taskType } : {}) });
        const patch: Partial<ReviewDraft> = suggestion
          ? { comment, suggestedGrade: suggestion.grade, suggestedReason: suggestion.reason }
          : { comment, suggestedGrade: null, suggestedReason: 'У работы нет критериев, оценку по шкале предложить нельзя.' };
        onEdit(id, patch);
        onUpdate(id, { ...patch, draftSaved: true });
        if (announce) setFeedback({ text: suggestion
          ? `Рекомендация: оценка ${suggestion.grade}. Её можно принять или изменить.`
          : 'Разбор готов. Критериев нет, поэтому оценка по шкале не предложена.' });
      })
      .catch((reason: unknown) => {
        autoStarted.current.delete(id);
        setError(reason instanceof Error ? reason.message : 'Проверка сейчас не выполнилась.');
      })
      .finally(() => {
        checkingRef.current = false;
        setChecking(false);
      });
  }, [onEdit, onUpdate, taskType, work, workId]);
  const checkManually = useCallback(() => {
    if (workId) autoStarted.current.add(workId);
    runCheck(true);
  }, [runCheck, workId]);
  const confirm = useCallback(() => { if (!settled) finish('completed'); }, [finish, settled]);
  const undo = useCallback(() => {
    if (!feedback?.previous) return;
    const { id, ...changes } = feedback.previous;
    onUpdate(id, changes);
    focusOnChange.current = id !== workId;
    choose(id);
    setFeedback({ text: 'Действие отменено' });
  }, [choose, feedback, onUpdate, workId]);
  const dismissFeedback = useCallback(() => setFeedback(undefined), []);

  const focusFragment = useCallback((target: HTMLElement | null) => {
    if (target !== viewport.current) return false;
    const selected = selectedId && root.current?.querySelector<HTMLButtonElement>(`[data-annotation="${CSS.escape(selectedId)}"]`);
    const fragment = selected || root.current?.querySelector<HTMLButtonElement>('[data-annotation][data-status="pending"]');
    if (!fragment) return false;
    fragment.focus();
    setSelectedId(fragment.value);
    return true;
  }, [selectedId]);
  const handleHotkeys = useWorkspaceHotkeys({ onGrade: setGrade, onNext: confirm, onFragment: focusFragment });
  const confirmLabel = autoAdvance && nextPending ? 'Подтвердить оценку и далее'
    : saved?.status === 'completed' ? 'Сохранить оценку' : 'Подтвердить оценку';

  return (
    <div className={styles.review}>
      <header className={styles.masthead}><h1>Проверка работ</h1><div className={styles.masthead__actions}>
        <button type="button" className={styles.masthead__receive} onClick={() => onAction('receive-work')}>Загрузить работу</button>
      </div></header>
      <section ref={root} className={styles.workspace} aria-label="Конвейер проверки" onKeyDown={handleHotkeys}>
        {work ? <>
          <ReviewQueue queue={queue} work={work} focusStudent={focusStudent} onChoose={choose} onNavChange={reportWorkNav} />
          <div className={styles.workspace__split}>
            <ReviewScan work={work} workNav={workNav} selectedId={selectedId} viewport={viewport} showAnnotations={showAnnotations}
              onShowAnnotations={onShowAnnotations} onSelect={selectFromScan} onChooseWork={choose} />
            <ReviewCriteria key={work.id} work={reviewed ?? work} selectedId={selectedId} error={error} autoAdvance={autoAdvance}
              confirmLabel={confirmLabel} settled={settled} onGrade={setGrade} onComment={setComment} onSelect={select} onAnnotation={annotate}
              onCriterion={changeCriterion} onConfirm={confirm} onCheck={checkManually} checking={checking} onAutoAdvance={onAutoAdvance} onShowOnScan={showOnScan} />
          </div>
        </> : <div className={styles.workspace__empty} role="status">
          <h2>Пока нет работ для проверки</h2>
          <p>Загрузите скан или PDF работы ученика. Файл сохранится на сервере и останется в очереди.</p>
          <button type="button" onClick={() => onAction('receive-work')}>Загрузить работу</button>
        </div>}
      </section>
      {feedback && <div className={styles.feedback}>
        <span role="status">{feedback.text}</span>
        {feedback.previous && <button type="button" onClick={undo}>Отменить</button>}
        <button type="button" onClick={dismissFeedback}>Закрыть</button>
      </div>}
    </div>
  );
});
