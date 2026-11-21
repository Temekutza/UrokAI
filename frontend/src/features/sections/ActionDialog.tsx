import { memo, useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type SyntheticEvent } from 'react';
import type { DashboardAction, DialogAction, Page } from '../../app/navigation';
import { DialogContent } from './DialogContent';
import { drafts, materials } from './demoContent';
import { useWorkspace } from './workspaceStore';
import styles from './sections.module.css';

const titles: Record<DialogAction, string> = {
  'search': 'Поиск',
  'lesson': drafts.lesson.title,
  'upload': 'Загрузить материалы',
  'receive-work': 'Загрузить работу ученика',
  'review-metrics': 'Метрики ИИ',
  'add-reminder': 'Новое напоминание',
  'resume-lesson': drafts['resume-lesson'].title,
  'reminder': drafts.reminder.title,
  'material-seasons': materials['material-seasons'].title,
  'material-fractions': materials['material-fractions'].title,
  'material-climate': materials['material-climate'].title,
  'add-class': 'Добавить класс',
};

interface Props {
  action: DialogAction;
  itemId: string | undefined;
  seed?: { title: string; description: string } | undefined;
  onClose: () => void;
  onNavigate: (page: Page) => void;
  onAction: (action: DashboardAction, itemId?: string) => void;
  onAssistantPrompt: (prompt: string) => void;
  onClass: (id: string) => void;
  onReview: (id: string) => void;
}

export const ActionDialog = memo(function ActionDialog({ action, itemId, seed, onClose, onNavigate, onAction, onAssistantPrompt, onClass, onReview }: Props) {
  const { plans } = useWorkspace();
  const reminder = action === 'reminder' && plans.find(({ id, kind }) => kind === 'reminder' && id === (itemId ?? drafts.reminder.id));
  const ref = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    const dialog = ref.current;
    const field = dialog?.querySelector<HTMLElement>('[data-start], input:not([type="checkbox"]):not([hidden]), textarea, select');
    (field ?? closeButton.current)?.focus();
  }, [action, itemId]);

  const close = useCallback(() => {
    ref.current?.close();
    onClose();
  }, [onClose]);
  const navigate = useCallback((page: Page) => {
    close();
    onNavigate(page);
  }, [close, onNavigate]);
  const sendPrompt = useCallback((prompt: string) => {
    close();
    onAssistantPrompt(prompt);
  }, [close, onAssistantPrompt]);
  const openClass = useCallback((id: string) => { close(); onClass(id); }, [close, onClass]);
  const openReview = (id: string) => { close(); onReview(id); };
  const cancel = useCallback((event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    if (!busy) close();
  }, [busy, close]);
  const click = useCallback((event: MouseEvent<HTMLDialogElement>) => {
    if (!busy && event.target === event.currentTarget) close();
  }, [busy, close]);
  const handleSearchEscape = useCallback((event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.defaultPrevented || event.key !== 'Escape' || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (event.target instanceof HTMLInputElement && event.target.type === 'search') {
      event.preventDefault();
      close();
    }
  }, [close]);

  return (
    <dialog ref={ref} aria-labelledby="action-title" className={styles.section__dialog} data-action={action}
      onCancel={cancel} onClick={click} onKeyDown={handleSearchEscape}>
      <div className={styles.section__dialogBody}>
        <header className={styles.section__heading}>
          <h2 id="action-title">{reminder ? reminder.title : titles[action]}</h2>
          <button ref={closeButton} className={styles.section__secondary} type="button" onClick={close} disabled={busy}>
            Закрыть
          </button>
        </header>
        <DialogContent key={`${action}-${itemId ?? ''}-${seed?.title ?? ''}`} action={action} itemId={itemId} seed={seed} onDone={navigate} onClose={close}
          onAction={onAction} onPrompt={sendPrompt} onClass={openClass} onReview={openReview} onBusy={setBusy} />
      </div>
    </dialog>
  );
});
