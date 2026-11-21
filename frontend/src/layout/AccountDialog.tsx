import { useEffect, useId, useRef, useState } from 'react';
import { accountPhoto, photoFromFile, saveAccountPhoto } from '../shared/accountProfile';
import styles from './AccountDialog.module.css';

export function AccountDialog({ accountId, name, onClose, onPhoto }: {
  accountId: string;
  name: string;
  onClose: () => void;
  onPhoto: (photo: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [photo, setPhoto] = useState(() => accountPhoto(accountId));
  const [photoError, setPhotoError] = useState('');
  const initials = name.trim().split(/\s+/u).slice(0, 2).map((word) => word[0] ?? '').join('').toLocaleUpperCase('ru');

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const close = () => {
    dialog.current?.close();
    onClose();
  };

  const applyPhoto = async (list: FileList | null) => {
    const next = list?.[0];
    if (!next) return;
    setPhotoError('');
    try {
      const data = await photoFromFile(next);
      saveAccountPhoto(accountId, data);
      setPhoto(data);
      onPhoto(data);
    } catch (cause) {
      setPhotoError(cause instanceof Error ? cause.message : 'Не удалось сохранить фото.');
    }
  };

  const removePhoto = () => {
    saveAccountPhoto(accountId, '');
    setPhoto('');
    onPhoto('');
    setPhotoError('');
  };

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <header className={styles.dialog__header}>
        <h2 id={titleId}>Профиль</h2>
        <button type="button" onClick={close}>Закрыть</button>
      </header>
      <p className={styles.dialog__name}>{name}</p>
      <div className={styles.photo}>
        <span className={styles.photo__preview} data-image={!!photo || undefined}>
          {photo ? <img src={photo} alt="" /> : initials}
        </span>
        <div className={styles.photo__actions}>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => { void applyPhoto(event.currentTarget.files); event.currentTarget.value = ''; }} />
          <button type="button" onClick={() => file.current?.click()}>Изменить фото</button>
          {photo && <button type="button" onClick={removePhoto}>Убрать фото</button>}
          {photoError && <p role="alert">{photoError}</p>}
        </div>
      </div>
    </dialog>
  );
}
