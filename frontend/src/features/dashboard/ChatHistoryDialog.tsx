import { useEffect, useRef } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import type { ChatSummary } from '../../shared/backend';
import styles from './Dashboard.module.css';

const when = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function chatWhen(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return when.format(date);
}

interface ChatHistoryDialogProps {
  threads: readonly ChatSummary[];
  currentId: string;
  busy: boolean;
  error: string;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export function ChatHistoryDialog({ threads, currentId, busy, error, onOpen, onDelete, onClose }: ChatHistoryDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const close = () => {
    dialog.current?.close();
    onClose();
  };

  return (
    <dialog ref={dialog} className={styles.history} aria-labelledby="chat-history-title"
      onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === dialog.current) close(); }}>
      <div className={styles.history__header}>
        <h2 id="chat-history-title">История чатов</h2>
        <button type="button" className={styles.history__close} aria-label="Закрыть" onClick={close}>
          <OutlineIcon name="close" size={18} />
        </button>
      </div>
      {error && <p className={styles.history__error} role="alert">{error}</p>}
      {busy && <p className={styles.history__note}>Дождитесь ответа, чтобы открыть другой чат.</p>}
      {threads.length === 0 && <p className={styles.history__empty}>Сохранённых чатов пока нет. Они появятся после первого запроса.</p>}
      {threads.length > 0 && (
        <ul className={styles.history__list}>
          {threads.map((thread) => (
            <li key={thread.id} className={styles.history__row}>
              <button type="button" className={styles.history__open} disabled={busy}
                aria-current={thread.id === currentId ? 'true' : undefined}
                onClick={() => onOpen(thread.id)}>
                <span className={styles.history__title}>{thread.title}</span>
                {chatWhen(thread.updatedAt) && <time className={styles.history__time} dateTime={thread.updatedAt}>{chatWhen(thread.updatedAt)}</time>}
              </button>
              <button type="button" className={styles.history__delete} disabled={busy} aria-label={`Удалить «${thread.title}»`}
                onClick={() => onDelete(thread.id)}>
                <OutlineIcon name="trash" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </dialog>
  );
}
