import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createId } from '../../shared/createId';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { VoiceField } from '../../shared/VoiceButton';
import { SelectField } from '../../shared/SelectField';
import { downloadAttachment } from '../sections/downloadAttachment';
import { subjects } from '../sections/school';
import type { Classroom } from '../sections/types';
import { UploadForm } from '../sections/UploadForm';
import type { AdaptationResult } from './adaptation';
import { canAdaptMaterial, formatMaterialMeta, withMaterialContent } from './catalog';
import { commitMaterialCatalog } from './catalogStorage';
import { cleanMaterialContent, MaterialContentEditor } from './MaterialContentEditor';
import { MaterialPreview } from './MaterialPreview';
import type { Material, MaterialCatalog } from './types';
import styles from './MaterialsPage.module.css';

export type MaterialDialogState =
  | { kind: 'folders' | 'new-folder' | 'upload' }
  | { kind: 'details' | 'actions' | 'rename' | 'metadata' | 'edit'; id: string }
  | { kind: 'rename-folder' | 'delete-folder'; id: string }
  | { kind: 'move' | 'delete'; ids: readonly string[] };

export interface MaterialFeedback {
  text: string;
  undo?: (catalog: MaterialCatalog) => MaterialCatalog;
}

const titles: Record<MaterialDialogState['kind'], string> = {
  folders: 'Управление папками', 'new-folder': 'Создать папку', 'rename-folder': 'Переименовать папку', 'delete-folder': 'Удалить папку',
  upload: 'Загрузить файл', details: 'Материал', actions: 'Действия с материалом', rename: 'Переименовать материал',
  metadata: 'Изменить класс и предмет', edit: 'Редактировать материал', move: 'Переместить материалы', delete: 'Удалить материалы',
};
type Mutation = (catalog: MaterialCatalog) => MaterialCatalog;
type Props = {
  dialog: MaterialDialogState;
  catalog: MaterialCatalog;
  classes: readonly Classroom[];
  folderId: string;
  onOpen: (dialog: MaterialDialogState) => void;
  onClose: () => void;
  onAdapt: (id: string) => void;
  onUseInTask: (item: Material) => void;
  onFolder: (id: string) => void;
  onUploaded: () => void;
  onFeedback: (feedback: MaterialFeedback) => void;
};

const itemById = (catalog: MaterialCatalog, id: string) => {
  const item = catalog.items.find((entry) => entry.id === id);
  if (!item) throw new Error('Материал больше не доступен.');
  return item;
};
const replaceItem = (catalog: MaterialCatalog, item: Material) => ({
  ...catalog, items: catalog.items.map((entry) => entry.id === item.id ? item : entry),
});

export function MaterialDialog({ dialog, catalog, classes, folderId, onOpen, onClose, onAdapt, onUseInTask, onFolder, onUploaded, onFeedback }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [discard, setDiscard] = useState(false);
  const [draft, setDraft] = useState<AdaptationResult>();
  const titleId = useId();
  const item = 'id' in dialog ? catalog.items.find(({ id }) => id === dialog.id) : undefined;
  const source = item?.sourceId ? catalog.items.find(({ id }) => item.sourceId === id) : undefined;
  const folder = 'id' in dialog ? catalog.folders.find(({ id }) => id === dialog.id) : undefined;
  const affected = 'ids' in dialog ? catalog.items.filter(({ id }) => dialog.ids.includes(id)) : [];
  const dirty = dialog.kind === 'edit' && draft !== undefined && draft !== item?.content;

  useEffect(() => {
    const element = modal.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    const target = modal.current;
    if (target) {
      target.scrollTop = 0;
      (target.querySelector<HTMLElement>('[data-start]') ?? target.querySelector('button'))?.focus();
    }
  }, [dialog, discard]);

  const close = () => { modal.current?.close(); onClose(); };
  const requestClose = () => {
    if (pending.current || busy) return;
    if (discard) setDiscard(false);
    else if (dirty) setDiscard(true);
    else close();
  };
  const show = (state: MaterialDialogState) => { setError(''); setDiscard(false); setDraft(undefined); onOpen(state); };
  const openFolder = (id: string) => { close(); onFolder(id); };
  const adapt = (id: string) => { close(); onAdapt(id); };
  const commit = async (update: Mutation, message: string, options?: { undo?: Mutation; after?: () => void }) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await commitMaterialCatalog(update);
      onFeedback({ text: message, ...(options?.undo ? { undo: options.undo } : {}) });
      if (options?.after) options.after(); else close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить изменения.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };

  const copy = (id: string) => {
    const copyId = createId();
    void commit((current) => {
      const source = itemById(current, id);
      const title = source.title.slice(0, 170) + ' — копия';
      const clone = { ...source, id: copyId, title, modifiedAt: Date.now() };
      return { ...current, items: [source.content ? withMaterialContent(clone, { ...source.content, title }) : clone, ...current.items] };
    }, 'Копия добавлена.');
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('name') ?? '').trim();
    const now = Date.now();
    const kind = dialog.kind;
    if (kind === 'new-folder' || kind === 'rename-folder') {
      if (!name) { setError('Введите название папки.'); return; }
      const id = kind === 'rename-folder' ? dialog.id : createId();
      void commit((current) => {
        if (current.folders.some((entry) => entry.id !== id && entry.name.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru'))) throw new Error('Папка с таким названием уже есть.');
        if (kind === 'rename-folder' && !current.folders.some((entry) => entry.id === id)) throw new Error('Папка больше не доступна.');
        return { ...current, folders: kind === 'new-folder' ? [...current.folders, { id, name }]
          : current.folders.map((entry) => entry.id === id ? { id, name } : entry) };
      }, kind === 'new-folder' ? 'Папка создана.' : 'Папка переименована.', { after: () => openFolder(id) });
    } else if (kind === 'delete-folder') {
      let removed: MaterialCatalog['folders'][number] | undefined;
      let moved: string[] = [];
      void commit((current) => {
        removed = current.folders.find(({ id }) => id === dialog.id);
        if (!removed) throw new Error('Папка больше не доступна.');
        moved = current.items.filter(({ folderId }) => folderId === dialog.id).map(({ id }) => id);
        return { folders: current.folders.filter(({ id }) => id !== dialog.id),
          items: current.items.map((entry) => entry.folderId === dialog.id ? { ...entry, folderId: null, modifiedAt: now } : entry) };
      }, 'Папка удалена. Материалы доступны в библиотеке.', {
        after: () => { if (folderId === dialog.id) openFolder(''); else close(); },
        undo: (current) => {
          const restored = removed;
          if (!restored || current.folders.some(({ name }) => name.toLocaleLowerCase('ru') === restored.name.toLocaleLowerCase('ru'))) {
            throw new Error('Не удалось восстановить папку с таким названием.');
          }
          return { folders: [...current.folders, restored],
            items: current.items.map((entry) => moved.includes(entry.id) && entry.folderId === null && entry.modifiedAt === now
              ? { ...entry, folderId: restored.id } : entry) };
        },
      });
    } else if (kind === 'delete' || kind === 'move') {
      const destination = String(fields.get('folder') ?? '');
      let deleted: Material[] = [];
      void commit((current) => {
        const relevant = current.items.filter(({ id }) => dialog.ids.includes(id));
        if (relevant.length !== dialog.ids.length || !relevant.length) throw new Error('Список материалов изменился. Повторите выбор.');
        if (kind === 'delete') {
          deleted = relevant;
          return { ...current, items: current.items.filter(({ id }) => !dialog.ids.includes(id)) };
        }
        if (destination && !current.folders.some(({ id }) => id === destination)) throw new Error('Эта папка больше не доступна.');
        return { ...current, items: current.items.map((entry) => dialog.ids.includes(entry.id)
          ? { ...entry, folderId: destination || null, modifiedAt: now } : entry) };
      }, kind === 'delete' ? 'Материалы удалены.' : 'Материалы перемещены.', kind === 'delete'
        ? { undo: (current) => ({ ...current, items: [...current.items, ...deleted.filter((entry) => !current.items.some(({ id }) => id === entry.id))
          .map((entry) => current.folders.some(({ id }) => id === entry.folderId) ? entry : { ...entry, folderId: null })] }) } : undefined);
    } else if (kind === 'rename' || kind === 'metadata' || kind === 'edit') {
      if (kind === 'rename' && !name) { setError('Введите название материала.'); return; }
      const content = draft ?? item?.content;
      let cleaned: AdaptationResult | undefined;
      if (kind === 'edit' && content) {
        try { cleaned = cleanMaterialContent(content); }
        catch (cause) { setError(cause instanceof Error ? cause.message : 'Проверьте поля материала.'); return; }
      }
      void commit((current) => {
        const source = itemById(current, dialog.id);
        if (item && source.modifiedAt !== item.modifiedAt) throw new Error('Материал изменился в другой вкладке. Откройте его снова.');
        const next = kind === 'metadata'
          ? { ...source, className: String(fields.get('class') ?? ''), subject: String(fields.get('subject') ?? ''), modifiedAt: now }
          : kind === 'rename' ? (source.content ? withMaterialContent(source, { ...source.content, title: name }) : { ...source, title: name, modifiedAt: now })
            : cleaned ? withMaterialContent(source, cleaned) : source;
        return replaceItem(current, next);
      }, 'Изменения сохранены.', { after: () => show({ kind: 'details', id: dialog.id }) });
    }
  };

  const folderForm = dialog.kind === 'new-folder' || dialog.kind === 'rename-folder';
  const submitForm = folderForm || dialog.kind === 'delete-folder' || dialog.kind === 'move' || dialog.kind === 'delete'
    || dialog.kind === 'edit' || dialog.kind === 'rename' || dialog.kind === 'metadata';
  const availableSubjects = [...new Set([...subjects.map(({ name }) => name), item?.subject ?? ''])].filter(Boolean).sort((a, b) => a.localeCompare(b, 'ru'));
  return <dialog ref={modal} className={styles.modal} data-wide={dialog.kind === 'details' || undefined} aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); requestClose(); }}>
    <div className={styles.modal__body}>
      <header className={styles.modal__header}>
        <h2 id={titleId}>{discard ? 'Закрыть редактор?' : dialog.kind === 'details' ? item?.title ?? titles.details : titles[dialog.kind]}</h2>
        <button type="button" aria-label="Закрыть" disabled={busy} onClick={requestClose}><OutlineIcon name="close" size={19} /></button>
      </header>
      {discard ? <div className={styles.modal__form}>
        <p>Несохранённые изменения будут потеряны.</p>
        <div className={styles.modal__footer}>
          <button type="button" data-start onClick={() => setDiscard(false)}>Продолжить редактирование</button>
          <button type="button" data-danger onClick={close}>Закрыть без сохранения</button>
        </div>
      </div> : <>
        {dialog.kind === 'upload' && <UploadForm folderId={folderId && folderId !== '-' ? folderId : null}
          onBusy={setBusy} onDone={(_, count, rejected) => {
            close();
            onUploaded();
            onFeedback({ text: 'Сохранено файлов: ' + count + (rejected ? '. Пропущено: ' + rejected + '.' : '.') });
          }} />}
        {dialog.kind === 'folders' && <div className={styles.modal__actions}>
          <button type="button" data-primary onClick={() => show({ kind: 'new-folder' })}>Создать папку</button>
          {catalog.folders.map((entry) => <div className={styles.modal__folderRow} key={entry.id}>
            <button type="button" onClick={() => openFolder(entry.id)}>{entry.name}</button>
            <button type="button" aria-label={'Переименовать папку ' + entry.name} onClick={() => show({ kind: 'rename-folder', id: entry.id })}><OutlineIcon name="pencil" size={18} /></button>
            <button type="button" aria-label={'Удалить папку ' + entry.name} onClick={() => show({ kind: 'delete-folder', id: entry.id })}><OutlineIcon name="trash" size={18} /></button>
          </div>)}
        </div>}
        {dialog.kind === 'actions' && item && <div className={styles.modal__actions}>
          <p>{item.title}</p>
          <button type="button" data-start onClick={() => show({ kind: 'details', id: item.id })}>Открыть</button>
          <button type="button" onClick={() => show({ kind: 'rename', id: item.id })}>Переименовать</button>
          <button type="button" disabled={busy} onClick={() => copy(item.id)}>Создать копию</button>
          <button type="button" onClick={() => show({ kind: 'metadata', id: item.id })}>Изменить класс и предмет</button>
          <button type="button" onClick={() => show({ kind: 'move', ids: [item.id] })}>Переместить в папку</button>
          <button type="button" onClick={() => show({ kind: 'delete', ids: [item.id] })}>Удалить</button>
          {error && <p role="alert">{error}</p>}
        </div>}
        {dialog.kind === 'details' && item && <div className={styles.modal__form}>
          <p>{formatMaterialMeta(item, catalog.folders.find(({ id }) => id === item.folderId)?.name)}</p>
          {item.sourceId && (source ? <button type="button" onClick={() => show({ kind: 'details', id: source.id })}>Открыть исходник «{source.title}»</button>
            : <p>Исходник больше не доступен в библиотеке.</p>)}
          <MaterialPreview item={item} />
          <div className={styles.modal__footer}>
            {item.file && <button type="button" onClick={() => { if (item.file) downloadAttachment(item.file); }}>Скачать файл</button>}
            {item.assets?.map((asset) => <a key={asset.id} href={asset.url + '?download=1'}>Скачать {asset.name}</a>)}
            <button type="button" disabled={busy} onClick={() => copy(item.id)}>Создать копию</button>
            {item.content && <button type="button" onClick={() => { show({ kind: 'edit', id: item.id }); setDraft(item.content); }}>Редактировать</button>}
            {item.content && item.type !== 'lesson' && <button type="button" onClick={() => { close(); onUseInTask(item); }}>Использовать в задании</button>}
            {canAdaptMaterial(item) && <button type="button" data-primary onClick={() => adapt(item.id)}>Создать на основе</button>}
          </div>
          {error && <p role="alert">{error}</p>}
        </div>}
        {submitForm && <form className={styles.modal__form} key={dialog.kind} onSubmit={submit} aria-busy={busy}>
          {(folderForm || dialog.kind === 'rename') && <label>Название<VoiceField><input name="name" data-start required maxLength={folderForm ? 60 : 180}
            defaultValue={dialog.kind === 'rename' ? item?.title : folder?.name} /></VoiceField></label>}
          {dialog.kind === 'delete-folder' && <p>Удалить папку «{folder?.name}»? Её файлы останутся в библиотеке без папки.</p>}
          {(dialog.kind === 'delete' || dialog.kind === 'move') && <>
            <p>{dialog.kind === 'delete' ? 'Будут удалены следующие материалы.' : 'Будут перемещены следующие материалы.'}</p>
            <ul>{affected.map(({ id, title }) => <li key={id}>{title}</li>)}</ul>
          </>}
          {dialog.kind === 'move' && <SelectField name="folder" label="Папка" start defaultValue="" placeholder="Без папки"
            options={[{ value: '', label: 'Без папки' }, ...catalog.folders.map(({ id, name }) => ({ value: id, label: name }))]} />}
          {dialog.kind === 'metadata' && <div className={styles.modal__fields}>
            <SelectField name="class" label="Класс" start defaultValue={item?.className ?? ''} placeholder="Без класса"
              options={[{ value: '', label: 'Без класса' }, ...[...classes].sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true }))
                .map(({ name }) => ({ value: name, label: name }))]} />
            <SelectField name="subject" label="Предмет" defaultValue={item?.subject ?? ''} placeholder="Без предмета"
              options={[{ value: '', label: 'Без предмета' }, ...availableSubjects.map((name) => ({ value: name, label: name }))]} />
          </div>}
          {dialog.kind === 'edit' && draft && <MaterialContentEditor value={draft} onChange={setDraft} />}
          {error && <p role="alert">{error}</p>}
          <div className={styles.modal__footer}><button type="button" disabled={busy} onClick={requestClose}>Отмена</button>
            <button type="submit" disabled={busy || ('ids' in dialog && !affected.length)}
              data-danger={dialog.kind === 'delete' || dialog.kind === 'delete-folder' || undefined}>
              {busy ? 'Сохраняем…' : dialog.kind === 'delete' || dialog.kind === 'delete-folder' ? 'Удалить'
                : dialog.kind === 'move' ? 'Переместить' : dialog.kind === 'new-folder' ? 'Создать папку' : 'Сохранить'}
            </button></div>
        </form>}
      </>}
    </div>
  </dialog>;
}
