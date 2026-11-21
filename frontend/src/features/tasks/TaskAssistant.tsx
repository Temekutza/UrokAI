import { useRef, useState } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { useWorkspace } from '../sections/workspaceStore';
import { gradeOf } from '../sections/school';
import { requestAssistant, requestDocument } from '../../shared/backend';
import { currentEngine } from '../../shared/engine';
import { textMatches } from '../../shared/fuzzySearch';
import { demoTaskSuggestion, type TaskSuggestion } from './taskAssistantDemo';
import { VoiceField } from '../../shared/VoiceButton';
import type { TaskReference, TaskRequest } from './types';
import styles from './TaskEditor.module.css';

interface Props {
  request: TaskRequest;
  items: readonly string[];
  criteria: readonly string[];
  references: TaskReference[];
  generated: boolean;
  onReferences: (change: (current: TaskReference[]) => TaskReference[]) => void;
  onApply: (suggestion: TaskSuggestion) => number;
}

export function TaskAssistant({ request, items, criteria, references, generated, onReferences, onApply }: Props) {
  const { materialCatalog } = useWorkspace();
  const [prompt, setPrompt] = useState('');
  const [exchange, setExchange] = useState(() => {
    if (!generated) return undefined;
    const grade = gradeOf(request.className);
    return {
      prompt: 'Подготовь задание по теме «' + request.topic + '»' + (grade ? ' для ' + grade + ' класса.' : '.'),
      answer: 'Черновик готов. Могу добавить ещё пару упражнений для разминки.',
    };
  });
  const [proposal, setProposal] = useState(() => generated
    ? demoTaskSuggestion(request, 'Добавь задания попроще', { items, criteria, references }) : undefined);
  const [materialSearch, setMaterialSearch] = useState('');
  const [showMaterials, setShowMaterials] = useState(false);
  const [attachmentFeedback, setAttachmentFeedback] = useState('');
  const [pending, setPending] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const available = materialCatalog.items
    .filter(({ title, id }) => !references.some((item) => item.id === id) && textMatches(materialSearch, title))
    .sort((a, b) => Number(b.subject === request.subject) - Number(a.subject === request.subject));

  const send = (message: string) => {
    const text = message.trim();
    if (!text || pending) return;
    const wantsCriteria = /критер|оценив/iu.test(text);
    const reference = references.find((item) => item.file || item.details?.trim());
    const current = wantsCriteria ? criteria : items;
    const context = [
      `Тема: ${request.topic || 'не указана'}`,
      `Класс: ${request.className || 'не указан'}`,
      `Предмет: ${request.subject || 'не указан'}`,
      `Уже в редакторе:\n${current.join('\n') || 'пока пусто'}`,
      reference?.details ? `Материал «${reference.title}»:\n${reference.details.slice(0, 3000)}` : '',
    ].filter(Boolean).join('\n\n');
    const promptText = wantsCriteria
      ? `Предложи два критерия оценивания. Пожелание: ${text}. Каждый критерий — отдельный пункт.`
      : `Предложи два упражнения. Пожелание: ${text}. Каждое упражнение — отдельный пункт.`;
    const applySuggestion = (suggestion: TaskSuggestion | undefined, answer: string) => {
      setProposal(suggestion);
      setExchange({ prompt: text, answer });
      setPrompt('');
    };
    setPending(true);
    const engine = currentEngine();
    const call = reference?.file
      ? requestDocument(promptText, engine, [reference.file])
      : requestAssistant(promptText, engine, context);
    call.then((result) => {
      const entries = result.items
        .map((entry) => entry.replace(/^\d+[.)]\s*/, '').trim())
        .filter((entry) => entry && !current.some((line) => line.trim() === entry))
        .slice(0, 2);
      const suggestion = entries.length
        ? { title: result.title, kind: wantsCriteria ? 'criteria' as const : 'items' as const, entries }
        : demoTaskSuggestion(request, text, { items, criteria, references });
      applySuggestion(suggestion, suggestion
        ? 'Посмотрите предложение перед добавлением.'
        : 'Подходящие варианты уже есть в редакторе. Попробуйте запросить задания другого уровня или критерии.');
    }).catch(() => {
      const suggestion = demoTaskSuggestion(request, text, { items, criteria, references });
      applySuggestion(suggestion, suggestion
        ? 'Модель сейчас недоступна. Показан локальный вариант.'
        : 'Модель сейчас недоступна, и локальный вариант тоже не подошёл.');
    }).finally(() => setPending(false));
  };

  const resolve = (apply: boolean) => {
    if (!proposal) return;
    const count = apply ? onApply(proposal) : 0;
    setExchange((previous) => previous && { ...previous, answer: apply
      ? count ? 'Предложение добавлено в редактор.' : 'Эти строки уже есть в редакторе.'
      : 'Предложение отклонено.' });
    setProposal(undefined);
  };

  const attach = (reference: TaskReference) => {
    onReferences((current) => current.some(({ id }) => id === reference.id) ? current : [...current, reference]);
    setAttachmentFeedback('Добавлен материал «' + reference.title + '».');
  };

  const attachFile = async (file: File) => {
    const id = [file.name, file.size, file.lastModified].join(':');
    if (references.some((item) => item.id === id)) {
      setAttachmentFeedback('Этот файл уже прикреплён.');
      return;
    }
    const format = file.name.split('.').at(-1)?.slice(0, 5).toUpperCase() ?? 'Файл';
    const text = file.type === 'text/plain' || /\.txt$/iu.test(file.name);
    const base = { id, format, title: file.name, file };
    let details = '';
    if (text) {
      try { details = (await file.slice(0, 2_000).text()).trim(); }
      catch { setAttachmentFeedback('Не удалось прочитать файл. Выберите его ещё раз.'); return; }
    }
    attach({ ...base, ...(details && { details }) });
    if (!text) setAttachmentFeedback('Файл прикреплён. Для предложений по содержанию добавьте текстовый файл или материал с описанием.');
  };

  return (
    <section className={styles.assistant} aria-labelledby="task-assistant-title">
      <h3 id="task-assistant-title">Помощь с ИИ {pending && <small>Ждём ответ</small>}</h3>
      <div className={styles.assistant__body}>
        <div className={styles.assistant__chat} aria-live="polite">
          {exchange ? <>
            <div className={styles.assistant__message} data-author="teacher">
              <span aria-hidden="true">МТ</span><p>{exchange.prompt}</p>
            </div>
            <div className={styles.assistant__message}>
              <span><OutlineIcon name="book" size={23} /></span><p>{exchange.answer}</p>
            </div>
          </> : <div className={styles.assistant__message}>
            <span><OutlineIcon name="book" size={23} /></span><p>Предложу упражнения по теме или помогу сформулировать критерии.</p>
          </div>}
        </div>
        {proposal && <div className={styles.assistant__proposal}>
          <details>
            <summary>{proposal.title}</summary>
            <ul>{proposal.entries.map((entry) => <li key={entry}>{entry}</li>)}</ul>
          </details>
          <div className={styles.assistant__proposalActions}>
            <button type="button" className={styles.primary} onClick={() => resolve(true)}>Применить</button>
            <button type="button" className={styles.secondary} onClick={() => resolve(false)}>Отклонить</button>
          </div>
        </div>}
        {!exchange && <div className={styles.assistant__suggestions}>
          <button type="button" onClick={() => send('Добавь задания попроще')}>Задания попроще</button>
          <button type="button" onClick={() => send('Предложи критерии')}>Предложить критерии</button>
        </div>}
      </div>
      <div className={styles.assistant__bottom}>
        {references.length > 0 && <ul className={styles.assistant__references} aria-label="Прикреплённые материалы">
          {references.map(({ id, title, format }) => <li key={id}>
            <span className={styles.assistant__file} data-format={format}>{format}</span>
            <span title={title}>{title}</span>
            <button type="button" className={styles.iconButton} aria-label={'Убрать ' + title} onClick={() => {
              onReferences((current) => current.filter((item) => item.id !== id));
              setAttachmentFeedback('Материал убран.');
            }}><OutlineIcon name="close" size={18} /></button>
          </li>)}
        </ul>}
        <button type="button" className={styles.assistant__materialsButton} aria-expanded={showMaterials} aria-controls="task-materials-list"
          onClick={() => setShowMaterials(!showMaterials)}>
          <OutlineIcon name="layers" size={20} /> Выбрать из материалов
          <OutlineIcon name="down" size={15} />
        </button>
        {showMaterials && <div className={styles.assistant__materials} id="task-materials-list">
          <VoiceField>
            <input type="search" aria-label="Поиск материалов" placeholder="Поиск по названию" value={materialSearch}
              onChange={(event) => setMaterialSearch(event.currentTarget.value)} />
          </VoiceField>
          {available.length ? <ul>{available.map((item) => <li key={item.id}>
            <button type="button" onClick={() => {
              const details = item.sourceText || item.description || item.content?.sections[0]?.items.join('\n');
              attach({
                id: item.id, title: item.title, format: item.format === 'pdf' ? 'PDF' : item.format === 'image' ? 'Фото' : 'Мат.',
                ...(details && { details }),
              });
              if (item.textStatus === 'scanned' || item.textStatus === 'deferred') {
                setAttachmentFeedback('Материал «' + item.title + '» добавлен. Текст из файла не извлечён, помощник не увидит содержимое.');
              }
              setShowMaterials(false);
              setMaterialSearch('');
            }}><OutlineIcon name="document" size={16} /> {item.title}</button>
          </li>)}</ul> : <p>Материалы не найдены.</p>}
        </div>}
        <div className={styles.assistant__compose}>
          <VoiceField>
            <textarea aria-label="Пожелание к заданию" rows={2} maxLength={600}
              placeholder="Напишите или продиктуйте пожелание…" value={prompt}
              onChange={(event) => setPrompt(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  send(prompt);
                }
              }} />
          </VoiceField>
          <div className={styles.assistant__composeActions}>
            <input hidden type="file" ref={fileInput} onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void attachFile(file);
              event.currentTarget.value = '';
            }} />
            <button type="button" className={styles.iconButton} title="Прикрепить файл" aria-label="Прикрепить файл"
              onClick={() => fileInput.current?.click()}><OutlineIcon name="clip" size={23} /></button>
            <button type="button" className={styles.assistant__send} title="Отправить" aria-label="Отправить пожелание"
              disabled={!prompt.trim() || pending} onClick={() => send(prompt)}><OutlineIcon name="up" size={22} /></button>
          </div>
        </div>
        <span className={styles.srOnly} role="status">{attachmentFeedback}</span>
      </div>
    </section>
  );
}

