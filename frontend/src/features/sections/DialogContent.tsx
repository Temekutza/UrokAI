import { memo, useCallback } from 'react';
import type { DashboardAction, DialogAction, Page } from '../../app/navigation';
import { ReviewMetricsPanel } from '../review/ReviewMetricsPanel';
import { ReceiveWorkForm } from '../review/ReceiveWorkForm';
import { AddClassForm } from './AddClassForm';
import { DraftForm } from './DraftForm';
import { SearchDialog } from './SearchDialog';
import { UploadForm } from './UploadForm';
import { draftActions, materialActions, materials } from './demoContent';
import { useWorkspace } from './workspaceStore';
import styles from './sections.module.css';

interface Props {
  action: DialogAction;
  itemId: string | undefined;
  onDone: (page: Page) => void;
  onClose: () => void;
  onAction: (action: DashboardAction, itemId?: string) => void;
  onPrompt: (prompt: string) => void;
  onClass: (id: string) => void;
  onReview: (id: string) => void;
  onBusy: (busy: boolean) => void;
}

export const DialogContent = memo(function DialogContent({ action, itemId, onDone, onClose, onAction, onPrompt, onClass, onReview, onBusy }: Props) {
  const { preferences } = useWorkspace();
  const openSettings = useCallback(() => onDone('settings'), [onDone]);
  const draftAction = draftActions.find((candidate) => candidate === action);
  const materialAction = materialActions.find((candidate) => candidate === action);
  const material = materialAction && materials[materialAction];
  const adaptMaterial = useCallback(() => {
    if (material) onPrompt(`Подготовь рабочий лист по материалу ${material.title}`);
  }, [material, onPrompt]);

  if (draftAction) return <DraftForm key={draftAction} action={draftAction} itemId={itemId} onDone={onDone} onReminder={onClose} />;
  if (material) return (
    <div className={styles.section__form}>
      <p className={styles.section__meta}>{material.meta}</p>
      <p>{material.description}</p>
      <button className={styles.section__primary} type="button" onClick={adaptMaterial}>Составить вопросы</button>
    </div>
  );
  switch (action) {
    case 'search': return <SearchDialog onDone={onDone} onAction={onAction} onClass={onClass} />;
    case 'receive-work': return <ReceiveWorkForm taskId={itemId} onReceived={onReview} />;
    case 'review-metrics': return <ReviewMetricsPanel />;
    case 'upload': return <UploadForm onDone={onDone} onBusy={onBusy} />;
    case 'add-class': return <AddClassForm onCreated={onClass} />;
    case 'profile': return (
      <div className={styles.section__form}>
        <p><strong>{preferences.name}</strong> · Учитель</p>
        <div><h3>Предметы учителя</h3><p>{preferences.subjects.join(' · ') || 'Предметы ещё не назначены.'}</p></div>
        <button className={styles.section__primary} type="button" onClick={openSettings}>Настроить профиль и предметы</button>
      </div>
    );
    default: return null;
  }
});
