import { useEffect, useId, useRef, type ReactNode } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import styles from './Cabinet.module.css';

export function CabinetDialog({ title, onClose, busy = false, children }: {
  title: string; onClose: () => void; busy?: boolean; children: ReactNode;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    element?.showModal();
    heading.current?.focus();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return <dialog ref={dialog} className={styles.dialog} aria-labelledby={id} onCancel={(event) => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <header className={styles.dialog__header}>
      <h2 id={id} ref={heading} tabIndex={-1}>{title}</h2>
      <button type="button" aria-label="Закрыть" disabled={busy} onClick={onClose}><OutlineIcon name="close" size={23} /></button>
    </header>
    {children}
  </dialog>;
}

