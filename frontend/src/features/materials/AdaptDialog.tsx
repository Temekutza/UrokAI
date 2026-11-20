import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from 'react';
import { createId } from '../../shared/createId';
import { OutlineIcon, type OutlineName } from '../../shared/OutlineIcon';
import { ClassOptions } from '../sections/SchoolFields';
import { subjectsFor } from '../sections/school';
import { useWorkspace } from '../sections/workspaceStore';
import { withMaterialContent } from './catalog';
import { commitMaterialCatalog } from './catalogStorage';
import { cleanMaterialContent, MaterialContentEditor } from './MaterialContentEditor';
import {
  adaptationFileError, adaptationFileExtensions, adaptationInstructionLimit, adaptationLengths, adaptationTextLimit,
  adaptationTypes, type AdaptationInput, type AdaptationLength, type AdaptationResult, type AdaptationType,
} from './adaptation';
import { requestAdaptation } from './requestAdaptation';
import type { Material } from './types';
import styles from './AdaptDialog.module.css';

type SourceKind = AdaptationInput['source']['kind'];
const sources: readonly { kind: SourceKind; label: string; icon: OutlineName }[] = [
  { kind: 'file', label: 'Из файла', icon: 'upload' },
  { kind: 'text', label: 'Из текста', icon: 'document' },
  { kind: 'library', label: 'Из библиотеки', icon: 'folder' },
];
const suggestions: readonly { label: string; instruction: string; type: AdaptationType; length?: AdaptationLength }[] = [
  { label: 'Сделать тест', instruction: 'Составьте тест по ключевым понятиям материала.', type: 'test' },
  { label: 'Упростить материал', instruction: 'Объясните материал простыми словами и добавьте понятный пример.', type: 'lesson', length: 'short' },
  { label: 'Сделать рабочий лист', instruction: 'Добавьте задания для самостоятельной работы с материалом.', type: 'worksheet' },
  { label: 'Подготовить план', instruction: 'Разделите урок на объяснение, практику и подведение итогов.', type: 'lesson' },
];
const subtitle = 'Создайте тест, рабочий лист или новый вариант урока из готового материала.';
const fileSize = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const fileDetails = (file: File) => {
  const [value, unit] = file.size >= 1_000_000 ? [file.size / 1_000_000, 'МБ'] : file.size >= 1_000 ? [file.size / 1_000, 'КБ'] : [file.size, 'Б'];
  return `${file.name.split('.').pop()?.toUpperCase()} · ${fileSize.format(value)} ${unit}`;
};

export function AdaptDialog({ materialId, onClose }: { materialId: string | undefined; onClose: () => void }) {
  const { classes, preferences, materialCatalog } = useWorkspace();
  const initial = materialCatalog.items.find(({ id }) => id === materialId);
  const [mode, setMode] = useState<SourceKind>(initial ? 'library' : 'file');
  const [libraryId, setLibraryId] = useState(initial?.id ?? '');
  const [file, setFile] = useState<File>();
  const [text, setText] = useState('');
  const [instruction, setInstruction] = useState('');
  const [classId, setClassId] = useState(() => classes.find(({ name }) => name === initial?.className)?.id ?? '');
  const className = classes.find(({ id }) => id === classId)?.name ?? '';
  const subjects = subjectsFor(className, preferences.subjects);
  const [subject, setSubject] = useState(() => subjects.find(({ name }) => name === initial?.subject)?.name ?? '');
  const [type, setType] = useState<AdaptationType>('test');
  const [length, setLength] = useState<AdaptationLength>('standard');
  const [withAnswers, setWithAnswers] = useState(true);
  const [withCriteria, setWithCriteria] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [sourceError, setSourceError] = useState('');
  const [requestError, setRequestError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AdaptationResult>();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [discard, setDiscard] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  const browse = useRef<HTMLButtonElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const sourceText = useRef<HTMLTextAreaElement>(null);
  const librarySelect = useRef<HTMLSelectElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const request = useRef<AbortController | null>(null);
  const savingRef = useRef(false);
  const backdropPressed = useRef(false);
  const id = useId();
  const hasResult = Boolean(result);

  useEffect(() => {
    const dialog = modal.current;
    dialog?.showModal();
    return () => { request.current?.abort(); dialog?.close(); };
  }, []);
  useEffect(() => {
    if (discard) modal.current?.querySelector<HTMLButtonElement>('[data-continue]')?.focus();
    else if (hasResult && !editing) resultHeading.current?.focus();
    else if (editing) modal.current?.querySelector<HTMLInputElement>('[data-start]')?.focus();
  }, [hasResult, editing, discard]);

  const close = () => { if (!savingRef.current) { request.current?.abort(); modal.current?.close(); onClose(); } };
  const requestClose = () => {
    if (savingRef.current) return;
    if (discard) setDiscard(false);
    else if (!saved && (result || file || text.trim() || instruction.trim() || libraryId)) setDiscard(true);
    else close();
  };
  const changeMode = (next: SourceKind) => { setMode(next); setSourceError(''); setRequestError(''); };
  const changeClass = (next: string, preferredSubject = subject) => {
    setClassId(next);
    const name = classes.find(({ id }) => id === next)?.name ?? '';
    const available = subjectsFor(name, preferences.subjects);
    setSubject(available.find((entry) => entry.name === preferredSubject)?.name ?? (available.length === 1 ? available[0]?.name ?? '' : ''));
  };
  const chooseMaterial = (next: string) => {
    setLibraryId(next);
    setSourceError('');
    const material = materialCatalog.items.find(({ id }) => id === next);
    if (material) changeClass(classes.find(({ name }) => name === material.className)?.id ?? classId, material.subject ?? subject);
  };
  const chooseFile = (files: FileList | null) => {
    if (!files?.length) return;
    const next = files[0];
    const error = files.length > 1 ? 'Добавьте один файл.' : next ? adaptationFileError(next) : '';
    setSourceError(error);
    setFile(error ? undefined : next);
  };
  const drop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setDragging(false);
    if (!submitting) chooseFile(event.dataTransfer.files);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (request.current) return;
    const material = materialCatalog.items.find(({ id }) => id === libraryId);
    const content = text.trim();
    const source: AdaptationInput['source'] | undefined = mode === 'file' ? file && { kind: 'file', file }
      : mode === 'text' ? content ? { kind: 'text', text: content } : undefined
      : material && { kind: 'library', materialId: material.id, title: material.title, description: material.description,
        ...(material.file ? { file: material.file } : {}) };
    if (!source) {
      setSourceError(mode === 'file' ? 'Загрузите файл с материалом.' : mode === 'text' ? 'Вставьте текст материала.' : 'Выберите материал из библиотеки.');
      (mode === 'file' ? browse.current : mode === 'text' ? sourceText.current : librarySelect.current)?.focus();
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setSubmitting(true);
    setSourceError('');
    setRequestError('');
    try {
      const next = await requestAdaptation({ source, classId, subject, type, length, withAnswers, withCriteria, instruction: instruction.trim() }, controller.signal);
      if (!controller.signal.aborted) { setResult(next); setSaved(false); setEditing(false); }
    } catch (error) {
      if (!controller.signal.aborted) setRequestError(error instanceof TypeError ? 'Не удалось связаться с сервисом. Повторите попытку.'
        : error instanceof Error ? error.message : 'Не удалось сформировать материал. Повторите попытку.');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setSubmitting(false);
    }
  };

  const save = async () => {
    if (!result || saved || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setRequestError('');
    try {
      const corrected = cleanMaterialContent(result);
      const item: Material = withMaterialContent({
        id: createId(), title: corrected.title, description: '', folderId: null, className, subject,
        type, format: type === 'test' ? 'test' : 'document', ...(type !== 'lesson' ? { use: 'classroom' as const } : {}),
        modifiedAt: Date.now(), bytes: 0, ...(mode === 'library' && libraryId ? { sourceId: libraryId } : {}),
      }, corrected);
      await commitMaterialCatalog((catalog) => ({ ...catalog, items: [item, ...catalog.items] }));
      setResult(corrected);
      setEditing(false);
      setSaved(true);
    } catch (cause) {
      setRequestError(cause instanceof Error ? cause.message : 'Не удалось сохранить материал.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const errorId = sourceError ? `${id}-error` : undefined;
  return (
    <dialog ref={modal} className={styles.adapt} aria-labelledby={`${id}-title`} aria-describedby={`${id}-subtitle`}
      onCancel={(event) => { event.preventDefault(); requestClose(); }}
      onPointerDown={(event) => { backdropPressed.current = event.target === event.currentTarget; }}
      onClick={(event) => { if (backdropPressed.current && event.target === event.currentTarget) requestClose(); }}>
      <div className={styles.adapt__body}>
        <header className={styles.adapt__header}>
          <div><h2 id={`${id}-title`}>Преобразовать материалы</h2><p id={`${id}-subtitle`}>{subtitle}</p></div>
          <button className={styles.adapt__close} type="button" aria-label="Закрыть" disabled={saving} onClick={requestClose}><OutlineIcon name="close" size={20} /></button>
        </header>
        {discard ? <section className={styles.adapt__result} aria-label="Закрыть редактор">
          <p>Несохранённые изменения будут потеряны.</p>
          <div className={styles.adapt__resultActions}>
            <button data-continue type="button" className={styles.adapt__secondary} onClick={() => setDiscard(false)}>Продолжить работу</button>
            <button type="button" className={styles.adapt__primary} onClick={close}>Закрыть без сохранения</button>
          </div>
        </section> : result ? <section className={styles.adapt__result} aria-labelledby={`${id}-result`}>
          <h3 id={`${id}-result`} ref={resultHeading} tabIndex={-1}>{result.title}</h3>
          {result.notice && <p>{result.notice}</p>}
          {editing ? <MaterialContentEditor value={result} onChange={setResult} /> : result.sections.map((section, index) => <div key={index}>
            <h4>{section.title}</h4><ol>{section.items.map((item, index) => <li key={index}>{item}</li>)}</ol>
          </div>)}
          <div className={styles.adapt__resultActions}>
            <button type="button" className={styles.adapt__secondary} disabled={saving} onClick={() => { setResult(undefined); setSaved(false); setEditing(false); }}>К параметрам</button>
            {!saved && !editing && <button type="button" className={styles.adapt__secondary} disabled={saving} onClick={() => setEditing(true)}>Редактировать</button>}
            <button type="button" className={styles.adapt__primary} onClick={() => void save()} disabled={saved || saving}>{saving ? 'Сохраняем…' : 'Сохранить в библиотеку'}</button>
          </div>
          {requestError && <p className={styles.adapt__error} role="alert">{requestError}</p>}
          {saved && <p role="status">Материал сохранён в библиотеке.</p>}
        </section> : <form onSubmit={submit} aria-busy={submitting}>
          <fieldset className={styles.adapt__form} disabled={submitting}>
            <fieldset className={styles.adapt__tabs} aria-label="Источник материала">
              {sources.map(({ kind, label, icon }) => <label key={kind}>
                <input type="radio" name="source" value={kind} checked={mode === kind} onChange={() => changeMode(kind)} />
                <OutlineIcon name={icon} size={22} />{label}
              </label>)}
            </fieldset>
            <div className={styles.adapt__columns}>
              <div className={styles.adapt__source}>
                {mode === 'file' && <>
                  <input ref={fileInput} type="file" aria-label="Файл материала" hidden accept={adaptationFileExtensions.map((extension) => `.${extension}`).join(',')}
                    onChange={(event) => { chooseFile(event.currentTarget.files); event.currentTarget.value = ''; }} />
                  <button type="button" ref={browse} className={styles.adapt__drop} aria-describedby={errorId} data-dragging={dragging || undefined}
                    onClick={() => fileInput.current?.click()} onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
                    onDragLeave={(event) => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false); }} onDrop={drop}>
                    <OutlineIcon name="upload" size={25} /><strong>Загрузите файл с материалом</strong><span>PDF, DOCX, PPTX до 50 МБ</span>
                  </button>
                  {file && <div className={styles.adapt__file}>
                    <span className={styles.adapt__fileIcon}><OutlineIcon name="document" size={23} /></span>
                    <span><strong>{file.name}</strong><small>{fileDetails(file)}</small></span>
                    <button type="button" aria-label="Удалить файл" onClick={() => { setFile(undefined); setSourceError(''); browse.current?.focus(); }}>
                      <OutlineIcon name="close" size={18} />
                    </button>
                  </div>}
                </>}
                {mode === 'text' && <label className={styles.adapt__label}>Текст материала
                  <textarea ref={sourceText} className={styles.adapt__text} name="text" maxLength={adaptationTextLimit} rows={5}
                    aria-describedby={errorId} value={text} placeholder="Вставьте текст, который нужно преобразовать" onChange={(event) => { setText(event.target.value); setSourceError(''); }} />
                </label>}
                {mode === 'library' && <label className={styles.adapt__label}>Материал из библиотеки
                  <select ref={librarySelect} className={styles.adapt__select} name="materialId" aria-describedby={errorId} value={libraryId} onChange={(event) => chooseMaterial(event.target.value)}>
                    <option value="">{materialCatalog.items.length ? 'Выберите материал' : 'В библиотеке пока нет материалов'}</option>
                    {materialCatalog.items.map(({ id, title, className }) => <option key={id} value={id}>{title}{className && ` · ${className}`}</option>)}
                  </select>
                </label>}
                {sourceError && <p className={styles.adapt__error} role="alert" id={errorId}>{sourceError}</p>}
                <div className={styles.adapt__instruction}>
                  <label htmlFor={`${id}-instruction`}>Опишите задачу простыми словами</label>
                  <div>
                    <textarea id={`${id}-instruction`} value={instruction} maxLength={adaptationInstructionLimit} rows={2}
                      placeholder="Например: сделать тест на 10 вопросов по этому материалу" onChange={(event) => setInstruction(event.target.value)} />
                    <button type="submit" aria-label="Сформировать по описанию"><OutlineIcon name="send" size={17} /></button>
                  </div>
                </div>
                <div className={styles.adapt__suggestions} aria-label="Примеры задач">
                  {suggestions.map((item) => <button type="button" key={item.label} onClick={() => {
                    setInstruction(item.instruction); setType(item.type); if (item.length) setLength(item.length);
                  }}>{item.label}</button>)}
                </div>
              </div>
              <div className={styles.adapt__settings}>
                <label className={styles.adapt__label}>Класс
                  <select className={styles.adapt__select} name="classId" value={classId} onChange={(event) => changeClass(event.target.value)} required>
                    <option value="" disabled>Выберите класс</option><ClassOptions classes={classes} byId />
                  </select>
                </label>
                <label className={styles.adapt__label}>Предмет
                  <select className={styles.adapt__select} name="subject" value={subject} onChange={(event) => setSubject(event.target.value)} required>
                    <option value="" disabled>{subjects.length ? 'Выберите предмет' : 'Нет предметов для класса'}</option>
                    {subjects.map(({ name }) => <option key={name}>{name}</option>)}
                  </select>
                </label>
                <label className={styles.adapt__label}>Тип материала
                  <select className={styles.adapt__select} name="type" value={type} onChange={(event) => setType(event.target.value as AdaptationType)}>
                    {Object.entries(adaptationTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <fieldset className={styles.adapt__length}>
                  <legend>Длина</legend>
                  <div>{(Object.keys(adaptationLengths) as AdaptationLength[]).map((value) => <label key={value}>
                    <input type="radio" name="length" value={value} checked={length === value} onChange={() => setLength(value)} />{adaptationLengths[value]}
                  </label>)}</div>
                </fieldset>
                <div className={styles.adapt__switches}>
                  <label>С ответами<input type="checkbox" role="switch" checked={withAnswers} onChange={(event) => setWithAnswers(event.target.checked)} /></label>
                  <label>Критерии оценивания<input type="checkbox" role="switch" checked={withCriteria} onChange={(event) => setWithCriteria(event.target.checked)} /></label>
                </div>
                {requestError && <p className={styles.adapt__error} role="alert">{requestError}</p>}
                <button className={styles.adapt__primary} type="submit">{submitting ? 'Формируем материал…' : 'Сформировать материал'}</button>
              </div>
            </div>
          </fieldset>
        </form>}
      </div>
    </dialog>
  );
}
