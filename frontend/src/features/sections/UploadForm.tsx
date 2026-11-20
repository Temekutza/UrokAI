import { useRef, useState, type FormEvent } from 'react';
import type { Page } from '../../app/navigation';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { createMaterialFromFile } from '../materials/catalog';
import { commitMaterialCatalog } from '../materials/catalogStorage';
import { isDidactic, materialTypes, materialUses, type MaterialType, type MaterialUse } from '../materials/types';
import { uploadAccept, validateUpload } from '../materials/validateUpload';
import { SchoolFields } from './SchoolFields';
import styles from './sections.module.css';

type UploadEntry = { file: File; error: string };
const fileKey = ({ name, size, lastModified }: File) => JSON.stringify([name, size, lastModified]);

export function UploadForm({ onDone, folderId = null, onBusy }: {
  onDone: (page: Page, count: number, rejected: number) => void;
  folderId?: string | null;
  onBusy?: (busy: boolean) => void;
}) {
  const [error, setError] = useState('');
  const [className, setClassName] = useState('');
  const [subject, setSubject] = useState('');
  const [type, setType] = useState<MaterialType | ''>('');
  const [files, setFiles] = useState<UploadEntry[]>([]);
  const [status, setStatus] = useState<'idle' | 'checking' | 'saving'>('idle');
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const valid = files.filter((entry) => !entry.error);

  const setBusy = (next: 'idle' | 'checking' | 'saving') => {
    busy.current = next !== 'idle';
    setStatus(next);
    onBusy?.(busy.current);
  };
  const addFiles = async (selected: FileList | null) => {
    if (!selected?.length || busy.current) return;
    setBusy('checking');
    setError('');
    try {
      const entries = await Promise.all([...selected].map(async (file) => ({ file, error: await validateUpload(file) })));
      setFiles((current) => [...new Map([...current, ...entries].map((entry) => [fileKey(entry.file), entry])).values()]);
    } finally {
      setBusy('idle');
    }
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy.current || !valid.length) return;
    const now = Date.now();
    const use = new FormData(event.currentTarget).get('use') as MaterialUse | null;
    setBusy('saving');
    setError('');
    try {
      await commitMaterialCatalog((current) => {
        if (folderId && !current.folders.some(({ id }) => id === folderId)) throw new Error('Папка больше не доступна. Откройте загрузку из библиотеки.');
        const items = valid.map(({ file }) => {
          const item = createMaterialFromFile(file, now, folderId);
          return { ...item, type: type || item.type, className, subject, ...(use ? { use } : {}) };
        });
        return { ...current, items: [...items, ...current.items] };
      });
      onDone('materials', valid.length, files.length - valid.length);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить файлы.');
    } finally {
      setBusy('idle');
    }
  };

  return <form className={styles.section__form} onSubmit={submit} aria-busy={status !== 'idle'}>
    <input ref={input} type="file" name="file" aria-label="Файлы для загрузки" accept={uploadAccept} multiple hidden
      onChange={(event) => { void addFiles(event.target.files); event.target.value = ''; }} />
    <button type="button" data-start className={styles.section__drop} data-dragging={dragging || undefined} disabled={status !== 'idle'}
      onClick={() => input.current?.click()} onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
      onDragLeave={(event) => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
      onDrop={(event) => { event.preventDefault(); setDragging(false); void addFiles(event.dataTransfer.files); }}>
      <OutlineIcon name="upload" size={25} /><strong>Выберите или перетащите файлы</strong><span>PDF, DOCX, PPTX и другие форматы до 50 МБ</span>
    </button>
    {status !== 'idle' && <p role="status">{status === 'checking' ? 'Проверяем файлы…' : 'Сохраняем файлы…'}</p>}
    {!!files.length && <ul className={styles.section__uploadList} aria-label="Выбранные файлы">
      {files.map(({ file, error }) => <li key={fileKey(file)}>
        <span>{file.name}{error && <small role="alert">{error}</small>}</span>
        <button className={styles.section__secondary} type="button" disabled={status !== 'idle'} onClick={() => setFiles((current) => current.filter((entry) => entry.file !== file))}
          aria-label={'Убрать файл ' + file.name}><OutlineIcon name="close" size={18} /></button>
      </li>)}
    </ul>}
    <details className={styles.section__uploadDetails}>
      <summary>Класс, предмет и тип материала</summary>
      <div className={styles.section__form}>
        <div className={styles.section__school}><SchoolFields className={className} subject={subject} onClass={setClassName} onSubject={setSubject} flatClasses /></div>
        <label className={styles.section__field}>Тип материала
          <select className={styles.section__input} value={type} onChange={(event) => setType(event.target.value as MaterialType | '')}>
            <option value="">Определить по файлу</option>
            {Object.entries(materialTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {type && isDidactic(type) && <label className={styles.section__field}>Использование
          <select className={styles.section__input} name="use">{Object.entries(materialUses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </label>}
      </div>
    </details>
    {error && <p className={styles.section__error} role="alert">{error}</p>}
    <button className={styles.section__primary} type="submit" disabled={!valid.length || status !== 'idle'}>
      {status === 'saving' ? 'Сохраняем…' : valid.length > 0 ? 'Сохранить в библиотеку · ' + valid.length : 'Сохранить в библиотеку'}
    </button>
  </form>;
}
