import { useId } from 'react';
import { downloadAttachment } from '../sections/downloadAttachment';
import { useWorkspace } from '../sections/workspaceStore';
import styles from '../sections/sections.module.css';

export function ReviewMetricsPanel() {
  const title = useId();
  const { reviewMetrics } = useWorkspace();
  const decisions = reviewMetrics.reduce((total, work) => total + work.checks.filter(({ teacherDecision }) => teacherDecision !== null).length, 0);

  const download = () => {
    const rows = reviewMetrics.map(({ workId: _workId, assignmentId: _assignmentId, criterionLabels: _criterionLabels, ...metric }) => metric);
    downloadAttachment(new File([JSON.stringify(rows, null, 2)], 'urokai-review-metrics.json', { type: 'application/json' }));
  };

  return (
    <section className={styles.section__form} aria-labelledby={title}>
      <h3 id={title}>Метрики проверки для ИИ</h3>
      <dl className={styles.section__metrics}>
        <div><dt>Работ за сессию</dt><dd>{reviewMetrics.length}</dd></div>
        <div><dt>Решений по критериям</dt><dd>{decisions}</dd></div>
      </dl>
      <p className={styles.section__meta}>
        Чтобы собрать данные, отметьте критерии и подтвердите проверку. В JSON входят оценки и решения по критериям без имён, ответов и сканов.
      </p>
      <button type="button" className={styles.section__secondary} disabled={!reviewMetrics.length} onClick={download}>
        Выгрузить метрики
      </button>
    </section>
  );
}
