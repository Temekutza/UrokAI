import { memo, useCallback, useState, type ChangeEvent, type MouseEvent } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { useWorkspace } from '../sections/workspaceStore';
import { criterionHistory } from './rubric';
import { ReviewSwitch } from './ReviewSwitch';
import type { Annotation, CriterionCheck, Grade, ReviewWork } from './types';
import styles from './ReviewPage.module.css';

const grades: Grade[] = [1, 2, 3, 4, 5];
const labels: Record<Annotation['status'], string> = {
  pending: 'Требует внимания', reviewed: 'Рассмотрена', accepted: 'Подтверждена', dismissed: 'Отклонена',
};
const suggestions = ['Уточни итоговый ответ', 'Ход решения верный', 'Обоснуй каждый шаг'];
const checkLabels = { match: 'Ожидаемая фраза найдена', missing: 'Ожидаемая фраза не найдена' } as const;
const maxCommentLength = 4000;

interface Props {
  work: ReviewWork;
  selectedId: string | null;
  error: string;
  autoAdvance: boolean;
  confirmLabel: string;
  onGrade: (grade: Grade) => void;
  onCriterion: (id: string, decision: NonNullable<CriterionCheck['teacherDecision']>) => void;
  onComment: (comment: string) => void;
  onSelect: (id: string) => void;
  onAnnotation: (status: 'accepted' | 'dismissed') => void;
  onConfirm: () => void;
  onRecheck: () => void;
  onSaveDraft: () => void;
  onCheck: () => void;
  checking: boolean;
  onAutoAdvance: (value: boolean) => void;
  onShowOnScan: (id: string) => void;
}

export const ReviewCriteria = memo(function ReviewCriteria({
  work, selectedId, error, autoAdvance, confirmLabel, onGrade, onCriterion, onComment, onSelect, onAnnotation, onConfirm,
  onRecheck, onSaveDraft, onCheck, checking, onAutoAdvance, onShowOnScan,
}: Props) {
  const { reviewMetrics } = useWorkspace();
  const [showHelp, setShowHelp] = useState(false);
  const [commentWarning, setCommentWarning] = useState(false);
  const grade = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    const value = grades.find((item) => String(item) === event.currentTarget.value);
    if (value !== undefined) onGrade(value);
  }, [onGrade]);
  const comment = useCallback((event: ChangeEvent<HTMLTextAreaElement>) => {
    setCommentWarning(false);
    onComment(event.currentTarget.value);
  }, [onComment]);
  const select = useCallback((event: MouseEvent<HTMLButtonElement>) => onSelect(event.currentTarget.value), [onSelect]);
  const showOnScan = useCallback((event: MouseEvent<HTMLButtonElement>) => onShowOnScan(event.currentTarget.value), [onShowOnScan]);
  const accept = useCallback(() => onAnnotation('accepted'), [onAnnotation]);
  const dismiss = useCallback(() => onAnnotation('dismissed'), [onAnnotation]);
  const help = useCallback(() => setShowHelp((value) => !value), []);
  const suggestion = useCallback((event: MouseEvent<HTMLButtonElement>) => {
    const text = event.currentTarget.value;
    const lines = work.comment.split('\n');
    const next = lines.includes(text) ? lines.filter((line) => line !== text).join('\n')
      : [work.comment.trimEnd(), text].filter(Boolean).join('\n');
    if (next.length > maxCommentLength) { setCommentWarning(true); return; }
    setCommentWarning(false);
    onComment(next);
  }, [onComment, work.comment]);
  const criteria = work.criteria ?? [];
  const fragments = work.annotations.map((annotation, index) => ({ ...annotation, number: index + 1 }));
  const extraFragments = fragments.filter(({ criterionId }) => !criteria.some(({ id }) => id === criterionId));

  return (
    <div className={styles.criteria}>
      {criteria.length > 0 && <section className={styles.criteria__rubricSection} aria-labelledby="criteria-title">
        <h2 id="criteria-title" className={styles.criteria__title}>Критерии проверки</h2>
        <ul className={styles.criteria__rubric}>
          {criteria.map((criterion) => {
            const { id, label, result, teacherDecision } = criterion;
            const history = criterionHistory(criterion, work, reviewMetrics);
            const evidence = fragments.filter(({ criterionId }) => criterionId === id);
            return (
              <li key={id} className={styles.criteria__criterion}
                data-active={evidence.some(({ id }) => id === selectedId) || undefined}>
                <strong>{label}</strong>
                {result !== 'teacher' && <small>{checkLabels[result]}</small>}
                {history && <small>Сверки этого задания в текущей сессии · зачтено {history.accepted} из {history.total}</small>}
                <div className={styles.criteria__criterionTools}>
                  <div className={styles.criteria__rubricDecisions} role="group" aria-label={label}>
                    <button type="button" aria-pressed={teacherDecision === 'accepted'} onClick={() => onCriterion(id, 'accepted')}>Зачтён</button>
                    <button type="button" aria-pressed={teacherDecision === 'rejected'} onClick={() => onCriterion(id, 'rejected')}>Не зачтён</button>
                  </div>
                  {work.scanUrl && evidence.map((fragment) => (
                    <button key={fragment.id} type="button" value={fragment.id} data-annotation={fragment.id} data-status={fragment.status}
                      aria-pressed={fragment.id === selectedId} className={styles.criteria__scanLink} onClick={showOnScan}>
                      <span className={styles.criteria__fragmentNumber}>{fragment.number}</span> На скане
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </section>}
      {extraFragments.length > 0 && <section className={styles.criteria__section} aria-labelledby="extra-fragments-title">
        <h2 id="extra-fragments-title" className={styles.criteria__title}>Дополнительные пометки</h2>
        <ul className={styles.criteria__fragments}>
          {extraFragments.map((annotation) => (
            <li key={annotation.id}>
              <button type="button" value={annotation.id} data-annotation={annotation.id} data-status={annotation.status}
                aria-expanded={annotation.id === selectedId} aria-controls={annotation.id === selectedId ? 'review-fragment-actions' : undefined}
                className={styles.criteria__fragment} onClick={select}>
                <span>{annotation.number}. {annotation.label}</span><small>{labels[annotation.status]}</small><OutlineIcon name="chevron" size={16} />
              </button>
              {selectedId === annotation.id && <div className={styles.criteria__annotationActions} id="review-fragment-actions">
                {work.scanUrl && <button type="button" value={annotation.id} onClick={showOnScan}>Показать на скане</button>}
                <button type="button" onClick={accept} disabled={annotation.status === 'accepted'}>Подтвердить пометку</button>
                <button type="button" onClick={dismiss} disabled={annotation.status === 'dismissed'}>Отклонить пометку</button>
              </div>}
            </li>
          ))}
        </ul>
      </section>}
      <section className={styles.criteria__verdict} aria-labelledby="review-verdict-title">
        <div className={styles.criteria__verdictHeader}>
          <h2 className={styles.criteria__title} id="review-verdict-title">Решение учителя</h2>
          <p>Выставьте итоговую оценку и подтвердите её.</p>
        </div>
        <div className={styles.criteria__section}>
          <h3 className={styles.criteria__label} id="review-grade-title">Итоговая оценка</h3>
          <div className={styles.criteria__grades} role="group" aria-labelledby="review-grade-title"
            aria-describedby={error ? 'review-grade-error' : undefined}>
            {grades.map((value) => (
              <button key={value} type="button" value={value} aria-pressed={work.grade === value} data-grade-choice
                aria-keyshortcuts={String(value)} onClick={grade}>{value}</button>
            ))}
          </div>
          {error && <p className={styles.criteria__error} id="review-grade-error" role="alert">{error}</p>}
        </div>
        <div className={styles.criteria__section}>
          <label className={styles.criteria__comment}>
            <span className={styles.criteria__label}>Комментарий ученику</span>
            <textarea value={work.comment} onChange={comment} maxLength={maxCommentLength} rows={3} placeholder="Добавьте комментарий"
              aria-describedby={commentWarning ? 'review-comment-warning' : undefined} />
          </label>
          {commentWarning && <p className={styles.criteria__error} id="review-comment-warning" role="alert">Сократите комментарий, чтобы добавить фразу.</p>}
          <div className={styles.criteria__snippets} role="group" aria-label="Шаблоны комментария">
            {suggestions.map((text) => <button key={text} value={text} type="button"
              aria-pressed={work.comment.split('\n').includes(text)} onClick={suggestion}>{text}</button>)}
          </div>
        </div>
        <div className={styles.criteria__decisions}>
          <button type="button" onClick={onConfirm} className={styles.criteria__next} aria-keyshortcuts="Enter">
            {confirmLabel}<kbd>Enter</kbd>
          </button>
          <div className={styles.criteria__secondary}>
            <button type="button" onClick={onRecheck}>Отправить на перепроверку</button>
            <button type="button" onClick={onCheck} disabled={checking}>{checking ? 'Проверяем' : 'Проверить с ИИ'}</button>
            <button type="button" onClick={onSaveDraft}>Сохранить черновик</button>
          </div>
        </div>
      </section>
      <div className={styles.criteria__footer}>
        <ReviewSwitch checked={autoAdvance} label="Автопереход к следующей" onChange={onAutoAdvance} />
        <button type="button" onClick={help} aria-label="Как работает автопереход" aria-expanded={showHelp} aria-controls="review-auto-help">
          <OutlineIcon name="info" size={22} />
        </button>
        <p id="review-auto-help" hidden={!showHelp}>После подтверждения или отправки на перепроверку откроется следующая непроверенная работа.</p>
      </div>
    </div>
  );
});
