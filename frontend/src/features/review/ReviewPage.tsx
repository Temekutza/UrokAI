import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DashboardAction } from '../../app/navigation';
import { ReviewCriteria } from './ReviewCriteria';
import { ReviewQueue } from './ReviewQueue';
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
  queue, activeId, edits, autoAdvance, showAnnotations, onShowAnnotations, onWorkChange, onEdit, onUpdate, onAction, onAutoAdvance,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>();
  const [error, setError] = useState('');
  const viewport = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLElement>(null);
  const focusOnChange = useRef(false);
  const index = Math.max(0, queue.findIndex(({ id }) => id === activeId));
  const saved = queue[index];
  const work = useMemo(() => saved && edits ? { ...saved, ...edits } : saved, [edits, saved]);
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

  const choose = useCallback((id: string) => {
    setSelectedId(null);
    setError('');
    onWorkChange(id);
  }, [onWorkChange]);
  const changePosition = useCallback((offset: number) => {
    const changed = queue[index + offset];
    if (changed) choose(changed.id);
  }, [choose, index, queue]);
  const previous = useCallback(() => changePosition(-1), [changePosition]);
  const next = useCallback(() => changePosition(1), [changePosition]);

  const edit = useCallback((changes: Partial<ReviewDraft>) => {
    if (!workId) return;
    setError('');
    onEdit(workId, changes);
  }, [onEdit, workId]);
  const setGrade = useCallback((grade: Grade) => edit({ grade }), [edit]);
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

  const saveDraft = useCallback(() => {
    if (!work) return;
    onUpdate(work.id, { grade: work.grade, comment: work.comment, annotations: work.annotations, ...(work.criteria ? { criteria: work.criteria } : {}), draftSaved: true });
    setError('');
    setFeedback({ text: 'Черновик сохранён в деморежиме' });
  }, [onUpdate, work]);
  const finish = useCallback((status: Exclude<ReviewStatus, 'pending'>) => {
    if (!work || !saved) return;
    if (status === 'completed' && work.grade === null) {
      setError('Выберите оценку перед подтверждением.');
      return;
    }
    onUpdate(work.id, { grade: work.grade, comment: work.comment, annotations: work.annotations, ...(work.criteria ? { criteria: work.criteria } : {}), status, draftSaved: false });
    setError('');
    const text = status === 'completed' ? 'Итоговая оценка сохранена'
      : work.submissionId ? 'Работа возвращена ученику на доработку в деморежиме' : 'Работа отправлена на перепроверку в деморежиме';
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
  const confirm = useCallback(() => finish('completed'), [finish]);
  const recheck = useCallback(() => finish('recheck'), [finish]);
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
        <button type="button" className={styles.masthead__receive} onClick={() => onAction('receive-work')}>Демо: поступление работы</button>
        <button type="button" className={styles.masthead__receive} onClick={() => onAction('review-metrics')}>Метрики ИИ</button>
      </div></header>
      <section ref={root} className={styles.workspace} aria-label="Конвейер проверки" onKeyDown={handleHotkeys}>
        {work ? <>
          <ReviewQueue queue={queue} work={work} position={index + 1} onChoose={choose} onPrevious={previous} onNext={next} />
          <div className={styles.workspace__split}>
            <ReviewScan work={work} selectedId={selectedId} viewport={viewport} showAnnotations={showAnnotations}
              onShowAnnotations={onShowAnnotations} onSelect={selectFromScan} />
            <ReviewCriteria key={work.id} work={work} selectedId={selectedId} error={error} autoAdvance={autoAdvance}
              confirmLabel={confirmLabel} onGrade={setGrade} onComment={setComment} onSelect={select} onAnnotation={annotate}
              onCriterion={changeCriterion} onConfirm={confirm} onRecheck={recheck} onSaveDraft={saveDraft} onAutoAdvance={onAutoAdvance} onShowOnScan={showOnScan} />
          </div>
        </> : <div className={styles.workspace__empty} role="status">В очереди пока нет работ.</div>}
      </section>
      {feedback && <div className={styles.feedback}>
        <span role="status">{feedback.text}</span>
        {feedback.previous && <button type="button" onClick={undo}>Отменить</button>}
        <button type="button" onClick={dismissFeedback}>Закрыть</button>
      </div>}
    </div>
  );
});
