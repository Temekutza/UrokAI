import { useEffect, useState, type FormEvent } from 'react';
import { cabinetFileUrl, deleteCabinetFile, listCabinetFiles, type CabinetFileItem } from '../../shared/backend';
import { SelectField } from '../../shared/SelectField';
import { VoiceField } from '../../shared/VoiceButton';
import { createId } from '../../shared/createId';
import { downloadAttachment } from '../sections/downloadAttachment';
import { SchoolFields } from '../sections/SchoolFields';
import { saveWorkspace, useWorkspace } from '../sections/workspaceStore';
import styles from '../sections/sections.module.css';
import { documentStatuses, documentTypes, type SchoolDocument } from './types';

function CabinetArchive() {
  const [items, setItems] = useState<CabinetFileItem[]>([]);
  const [note, setNote] = useState('');

  const refresh = () => {
    listCabinetFiles()
      .then((next) => { setItems(next); setNote(''); })
      .catch((error: unknown) => setNote(error instanceof Error ? error.message : 'Архив файлов сейчас недоступен.'));
  };

  useEffect(() => { refresh(); }, []);

  const remove = (id: number) => {
    deleteCabinetFile(id)
      .then(refresh)
      .catch((error: unknown) => setNote(error instanceof Error ? error.message : 'Файл уже удалён.'));
  };

  return (
    <section className={styles.section__card} aria-labelledby="cabinet-files-title">
      <header className={styles.section__heading}>
        <h2 id="cabinet-files-title">Файлы кабинета</h2>
        <button type="button" className={styles.section__secondary} onClick={refresh}>Обновить</button>
      </header>
      <p className={styles.section__meta}>Сюда попадают файлы, которые backend сохранил после проверки, сдачи и сборки презентаций.</p>
      {note && <p className={styles.section__error} role="alert">{note}</p>}
      {items.length === 0 && !note && <p>В архиве пока нет файлов.</p>}
      {items.map((item) => (
        <article key={item.id} className={styles.section__document}>
          <h3>{item.name}</h3>
          <p className={styles.section__meta}>{item.kind} · {item.size} Б</p>
          <div className={styles.section__actions}>
            <a className={styles.section__secondary} href={cabinetFileUrl(item.id)}>Скачать</a>
            <button type="button" className={styles.section__secondary} onClick={() => remove(item.id)}>Удалить</button>
          </div>
        </article>
      ))}
    </section>
  );
}

export function DocumentsPage() {
  const { documents, preferences } = useWorkspace();
  const [editing, setEditing] = useState<SchoolDocument | 'new' | null>(null);
  const [className, setClassName] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const previous = editing && editing !== 'new' ? editing : undefined;

  const open = (document: SchoolDocument | 'new') => {
    setClassName(document === 'new' ? '' : document.className);
    setSubject(document === 'new' ? '' : document.subject);
    setEditing(document);
    setMessage('');
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get('title') ?? '').trim();
    const type = documentTypes.find((item) => item === form.get('type'));
    if (!title || !type) { setMessage('Укажите название и вид документа.'); return; }
    const attachment = form.get('file');
    const file = attachment instanceof File && attachment.size ? attachment : previous?.file;
    const document: SchoolDocument = {
      id: previous?.id ?? createId(), title, type, status: previous?.status ?? 'Черновик',
      className, subject, text: String(form.get('text') ?? '').trim(), author: previous?.author ?? preferences.name,
      ...(file ? { file } : {}),
    };
    saveWorkspace((current) => ({ ...current, documents: [document, ...current.documents.filter(({ id }) => id !== document.id)] }));
    setEditing(null);
    setMessage('Документ сохранён.');
  };

  const advance = (document: SchoolDocument) => {
    const status = documentStatuses[documentStatuses.indexOf(document.status) + 1];
    if (!status) return;
    saveWorkspace((current) => ({ ...current, documents: current.documents.map((item) => item.id === document.id ? { ...item, status } : item) }));
    setMessage(`«${document.title}» · ${status}`);
  };

  return (
    <>
    <section className={styles.section__card} aria-labelledby="documents-title">
      <header className={styles.section__heading}>
        <h2 id="documents-title">Документы учителя</h2>
        {!editing && <button type="button" className={styles.section__primary} onClick={() => open('new')}>Создать документ</button>}
      </header>
      <p className={styles.section__meta} role="status">{message}</p>
      {editing ? <form key={previous?.id ?? 'new'} className={styles.section__form} onSubmit={save}>
        <label className={styles.section__field}>Название
          <VoiceField><input className={styles.section__input} name="title" defaultValue={previous?.title} maxLength={100} required /></VoiceField>
        </label>
        <SelectField name="type" label="Вид документа" defaultValue={previous?.type ?? documentTypes[0]}
          options={documentTypes.map((type) => ({ value: type, label: type }))} />
        <div className={styles.section__school}>
          <SchoolFields className={className} subject={subject} onClass={setClassName} onSubject={setSubject} />
        </div>
        <label className={styles.section__field}>Текст документа
          <VoiceField><textarea className={styles.section__input} name="text" defaultValue={previous?.text} rows={5} maxLength={12000} /></VoiceField>
        </label>
        <label className={styles.section__field}>Вложение{previous?.file && ` · ${previous.file.name}`}
          <input className={styles.section__input} name="file" type="file" />
        </label>
        <div className={styles.section__actions}>
          <button className={styles.section__primary} type="submit">Сохранить документ</button>
          <button className={styles.section__secondary} type="button" onClick={() => setEditing(null)}>Отмена</button>
        </div>
      </form> : <div className={styles.section__form}>
        {documents.length === 0 && <p>Здесь появятся планы, отчёты и заявления.</p>}
        {documents.map((document) => (
          <article key={document.id} className={styles.section__document}>
            <h3>{document.title}</h3>
            <p className={styles.section__meta}>{[document.type, document.author, document.className, document.subject, document.status].filter(Boolean).join(' · ')}</p>
            {document.text && <p>{document.text}</p>}
            <div className={styles.section__actions}>
              {document.status === 'Черновик' && <button type="button" className={styles.section__secondary} onClick={() => open(document)}>Редактировать</button>}
              <button type="button" className={styles.section__secondary} onClick={() => downloadAttachment(new File([
                [document.title, document.type, document.author, document.className, document.subject, document.status, '', document.text].join('\n'),
              ], 'Документ.txt', { type: 'text/plain;charset=utf-8' }))}>Скачать документ</button>
              {document.file && <button type="button" className={styles.section__secondary} onClick={() => { if (document.file) downloadAttachment(document.file); }}>Скачать вложение</button>}
              {document.status !== 'Согласован' && <button type="button" className={styles.section__primary} onClick={() => advance(document)}>
                {document.status === 'Черновик' ? 'Передать на согласование' : 'Отметить согласованным'}
              </button>}
            </div>
          </article>
        ))}
      </div>}
    </section>
    <CabinetArchive />
    </>
  );
}
