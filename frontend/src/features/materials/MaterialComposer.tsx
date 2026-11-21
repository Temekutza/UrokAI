import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createId } from '../../shared/createId';
import { SelectField } from '../../shared/SelectField';
import { OutlineIcon, type OutlineName } from '../../shared/OutlineIcon';
import { VoiceField } from '../../shared/VoiceButton';
import { subjectsFor } from '../sections/school';
import { useWorkspace } from '../sections/workspaceStore';
import {
  adaptationDifficulties, adaptationInstructionLimit, adaptationQuestionCounts,
  type AdaptationDifficulty, type AdaptationInput, type AdaptationQuestionCount, type AdaptationResult, type AdaptationType,
} from './adaptation';
import { canAdaptMaterial, librarySourceText, withMaterialContent } from './catalog';
import { commitMaterialCatalog } from './catalogStorage';
import { cleanMaterialContent, MaterialContentEditor } from './MaterialContentEditor';
import { requestAdaptation } from './requestAdaptation';
import { materialTypes, type Material } from './types';
import styles from './MaterialsPage.module.css';

const choices: readonly { type: AdaptationType; label: string; icon: OutlineName }[] = [
  { type: 'test', label: 'Тест', icon: 'tasks' },
  { type: 'worksheet', label: 'Рабочий лист', icon: 'document' },
  { type: 'questions', label: 'Вопросы для повторения', icon: 'list' },
  { type: 'lesson', label: 'План урока', icon: 'book' },
];
const createLabels: Record<AdaptationType, string> = {
  test: 'Создать тест', worksheet: 'Создать рабочий лист', questions: 'Подготовить вопросы', lesson: 'Подготовить план урока',
};
const demoMode = import.meta.env.VITE_MATERIAL_ADAPTATION_MODE !== 'api';

export function MaterialComposer({ intent, materialId, onClose, onSaved }: {
  intent: 'source' | 'topic';
  materialId: string | undefined;
  onClose: () => void;
  onSaved: (id: string) => void;
}) {
  const { materialCatalog, classes, preferences } = useWorkspace();
  const initial = materialCatalog.items.find(({ id }) => id === materialId);
  const initialClassId = classes.find(({ name }) => name === initial?.className)?.id ?? '';
  const initialSubject = initial?.subject ?? '';
  const [type, setType] = useState<AdaptationType>();
  const [topic, setTopic] = useState('');
  const [classId, setClassId] = useState(initialClassId);
  const className = classes.find(({ id }) => id === classId)?.name ?? '';
  const availableSubjects = subjectsFor(className, preferences.subjects);
  const [subject, setSubject] = useState(initialSubject);
  const [count, setCount] = useState<AdaptationQuestionCount>(5);
  const [difficulty, setDifficulty] = useState<AdaptationDifficulty>('standard');
  const [instruction, setInstruction] = useState('');
  const [withAnswers, setWithAnswers] = useState(true);
  const [withCriteria, setWithCriteria] = useState(false);
  const [result, setResult] = useState<AdaptationResult>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'generating' | 'saving'>();
  const [discard, setDiscard] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  const controller = useRef<AbortController | null>(null);
  const saving = useRef(false);
  const savedId = useRef<string | undefined>(undefined);
  const id = useId();
  const phase = result ? 'result' : type ? 'settings' : 'choice';
  const displayTitle = discard ? 'Закрыть редактор?' : phase === 'result' ? 'Проверьте материал' : phase === 'settings' && type
    ? createLabels[type] : intent === 'source' ? 'Что хотите подготовить?' : 'Что хотите создать?';
  const alternatives = [...new Set([...availableSubjects.map(({ name }) => name), subject])].filter(Boolean);
  const disabledSource = intent === 'source' && (!initial || !canAdaptMaterial(initial));
  const dirty = !!(result || type || topic || instruction || classId !== initialClassId || subject !== initialSubject
    || count !== 5 || difficulty !== 'standard' || !withAnswers || withCriteria);

  useEffect(() => {
    const element = modal.current;
    element?.showModal();
    return () => { controller.current?.abort(); element?.close(); };
  }, []);
  useEffect(() => {
    if (modal.current) modal.current.scrollTop = 0;
    if (discard) continueButton.current?.focus(); else heading.current?.focus();
  }, [phase, discard]);

  const close = () => { controller.current?.abort(); modal.current?.close(); onClose(); };
  const closeRequested = () => {
    if (saving.current) return;
    if (discard) setDiscard(false);
    else if (dirty) setDiscard(true);
    else close();
  };
  const changeClass = (next: string) => {
    setClassId(next);
    const name = classes.find(({ id }) => id === next)?.name ?? '';
    if (!subjectsFor(name, preferences.subjects).some((entry) => entry.name === subject)) setSubject('');
  };

  const generate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!type || controller.current) return;
    const name = topic.trim();
    if (intent === 'topic' && !name) { setError('Введите тему материала.'); return; }
    const source: AdaptationInput['source'] | undefined = intent === 'topic' ? { kind: 'topic', topic: name }
      : initial && { kind: 'library', materialId: initial.id, title: initial.title, description: librarySourceText(initial), ...(initial.file ? { file: initial.file } : {}) };
    if (!source || disabledSource) { setError('Исходный материал недоступен. Откройте другой файл.'); return; }
    const request = new AbortController();
    controller.current = request;
    setBusy('generating');
    setError('');
    try {
      const artifact = await requestAdaptation({
        source, classId, subject, type, length: 'standard', withAnswers: type !== 'lesson' && withAnswers, withCriteria,
        instruction: instruction.trim(), ...(type !== 'lesson' ? { questionCount: count, difficulty } : {}),
      }, request.signal);
      if (!request.signal.aborted) {
        setResult(artifact);
        const itemId = savedId.current ?? createId();
        savedId.current = itemId;
        await publishGenerated(itemId, artifact);
      }
    } catch (cause) {
      if (!request.signal.aborted) setError(cause instanceof TypeError ? 'Не удалось связаться с сервисом. Попробуйте ещё раз.'
        : cause instanceof Error ? cause.message : 'Не удалось подготовить материал.');
    } finally {
      controller.current = null;
      setBusy(undefined);
    }
  };

  const publishGenerated = async (itemId: string, content: AdaptationResult) => {
    await commitMaterialCatalog((catalog) => {
      const inheritedFolder = catalog.folders.some(({ id }) => id === initial?.folderId) ? initial?.folderId ?? null : null;
      const newItem: Material = {
        id: itemId, title: content.title, type: type ?? 'lesson', format: type === 'test' ? 'test' : 'document',
        className, subject, folderId: inheritedFolder, modifiedAt: Date.now(), bytes: 0, description: '',
        ...(initial ? { sourceId: initial.id } : {}),
        ...(type === 'test' || type === 'worksheet' ? { use: 'classroom' as const } : {}),
      };
      return { ...catalog, items: [withMaterialContent(newItem, content), ...catalog.items.filter(({ id }) => id !== itemId)] };
    });
  };
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!result || !type || saving.current) return;
    saving.current = true;
    setBusy('saving');
    setError('');
    try {
      const content = cleanMaterialContent(result);
      const itemId = savedId.current ?? createId();
      savedId.current = itemId;
      await publishGenerated(itemId, content);
      modal.current?.close();
      onSaved(itemId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить материал.');
    } finally {
      saving.current = false;
      setBusy(undefined);
    }
  };

  return <dialog className={styles.modal} ref={modal} aria-labelledby={id} onCancel={(event) => { event.preventDefault(); closeRequested(); }}>
    <div className={styles.modal__body}>
      <header className={styles.modal__header}>
        <h2 ref={heading} id={id} tabIndex={-1}>{displayTitle}</h2>
        <button type="button" aria-label="Закрыть" disabled={busy === 'saving'} onClick={closeRequested}><OutlineIcon name="close" size={19} /></button>
      </header>
      {discard ? <div className={styles.modal__form}>
        <p>Несохранённые изменения будут потеряны.</p>
        <div className={styles.modal__footer}>
          <button ref={continueButton} type="button" onClick={() => setDiscard(false)}>Продолжить работу</button>
          <button type="button" data-danger onClick={close}>Закрыть без сохранения</button>
        </div>
      </div> : <>
        {initial && <div className={styles.composer__source}><strong>{initial.title}</strong>
          <span>{[materialTypes[initial.type], initial.className].filter(Boolean).join(' · ')}</span>
        </div>}
        {disabledSource && <p role="alert">Этот материал недоступен для преобразования.</p>}
        {phase === 'choice' && !disabledSource && <div className={styles.composer__choices}>
          {choices.map(({ type, label, icon }) => <button key={type} type="button" onClick={() => { setType(type); setError(''); }}>
            <OutlineIcon name={icon} size={22} />{intent === 'source' && type === 'lesson' ? 'Другой вариант урока' : label}
          </button>)}
        </div>}
        {phase === 'settings' && type && <form className={styles.modal__form} onSubmit={(event) => void generate(event)} aria-busy={busy === 'generating'}>
          <fieldset className={styles.composer__fields} disabled={!!busy}>
            {intent === 'topic' && <label>Тема<VoiceField><input required maxLength={180} value={topic} onChange={(event) => setTopic(event.target.value)} /></VoiceField></label>}
            <div className={styles.modal__fields}>
              <SelectField label="Класс" value={classId} onChange={changeClass} placeholder="Без класса"
                options={[{ value: '', label: 'Без класса' }, ...[...classes].sort((first, second) => first.name.localeCompare(second.name, 'ru', { numeric: true }))
                  .map(({ id, name }) => ({ value: id, label: name }))]} />
              <SelectField label="Предмет" value={subject} onChange={setSubject} placeholder="Без предмета"
                options={[{ value: '', label: 'Без предмета' }, ...alternatives.map((name) => ({ value: name, label: name }))]} />
            </div>
            {type !== 'lesson' && <div className={styles.modal__fields}>
              <SelectField label={type === 'worksheet' ? 'Количество заданий' : 'Количество вопросов'} value={String(count)}
                onChange={(value) => setCount(Number(value) as AdaptationQuestionCount)}
                options={adaptationQuestionCounts.map((value) => ({ value: String(value), label: String(value) }))} />
              <SelectField label="Сложность" value={difficulty} onChange={(value) => setDifficulty(value as AdaptationDifficulty)}
                options={Object.entries(adaptationDifficulties).map(([value, label]) => ({ value, label }))} />
            </div>}
            <details className={styles.composer__details}>
              <summary>Дополнительные настройки</summary>
              <label>Пожелания<VoiceField><textarea rows={3} maxLength={adaptationInstructionLimit} value={instruction} onChange={(event) => setInstruction(event.target.value)} /></VoiceField></label>
              {type !== 'lesson' && <label><input type="checkbox" checked={withAnswers} onChange={(event) => setWithAnswers(event.target.checked)} />Добавить ответы</label>}
              <label><input type="checkbox" checked={withCriteria} onChange={(event) => setWithCriteria(event.target.checked)} />Добавить критерии оценивания</label>
            </details>
          </fieldset>
          {demoMode && <p className={styles.composer__notice}>Демонстрационный режим. Черновик создаётся по локальному шаблону.</p>}
          {error && <p role="alert">{error}</p>}
          {busy === 'generating' && <p role="status">Подготавливаем черновик…</p>}
          <div className={styles.modal__footer}>
            {busy === 'generating' ? <button type="button" onClick={() => controller.current?.abort()}>Отменить подготовку</button>
              : <button type="button" onClick={() => { setType(undefined); setError(''); }}>К выбору типа</button>}
            <button type="submit" disabled={!!busy || disabledSource}>{createLabels[type]}</button>
          </div>
        </form>}
        {result && <form className={styles.modal__form} onSubmit={(event) => void save(event)} aria-busy={busy === 'saving'}>
          <p className={styles.composer__notice}>{result.notice ?? 'Черновик создан автоматически. Проверьте формулировки и ответы.'}</p>
          <fieldset className={styles.composer__fields} disabled={!!busy}><MaterialContentEditor value={result} onChange={setResult} /></fieldset>
          {error && <p role="alert">{error}</p>}
          <div className={styles.composer__editorFooter}><button type="submit" disabled={!!busy}>{busy ? 'Сохраняем…' : 'Уже в материалах · открыть'}</button></div>
        </form>}
      </>}
    </div>
  </dialog>;
}
