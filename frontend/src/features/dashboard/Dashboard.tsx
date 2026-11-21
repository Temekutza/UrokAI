import { memo, useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import { taskMastheadDate } from '../tasks/taskDates';
import { listChats, readChat, type ChatMessageDraft, type ChatSummary } from '../../shared/backend';
import { OutlineIcon, type OutlineName } from '../../shared/OutlineIcon';
import { startListening } from '../../shared/voice';
import { SelectField } from '../../shared/SelectField';
import { currentEngine, engineLabel, setAssistantEngine, useAssistantEngine } from '../../shared/engine';
import { ChatHistoryDialog } from './ChatHistoryDialog';
import {
  chatReplyPending,
  clearChatReplyPending,
  consumeChatDirty,
  conversationContext,
  markChatReplyPending,
  notifyChatSaved,
  openedFrom,
  readOpenChat,
  rememberOpenChat,
  removeStoredChat,
  saveChatMessage,
  startStoredChat,
  subscribeChatSaved,
  waitForChatWrites,
  type ChatView,
  type OpenedChat,
} from './chatHistory';
import { askHomeAssistant, homeTools, type HomeAction, type HomeToolCard } from './homeAssistant';
import styles from './Dashboard.module.css';

const suggestions: readonly { label: string; prompt: string; tool: HomeAction; icon: OutlineName }[] = [
  { label: 'Подготовить урок', prompt: 'Подготовь урок', tool: 'lesson', icon: 'book' },
  { label: 'Создать тест', prompt: 'Создай тест', tool: 'test', icon: 'test' },
  { label: 'Рабочий лист', prompt: 'Подготовь рабочий лист', tool: 'worksheet', icon: 'layers' },
  { label: 'Презентация', prompt: 'Подготовь презентацию', tool: 'presentation', icon: 'document' },
];

type ChatMessage = ChatView | { id: string; role: 'thinking'; provider: string; startedAt: number };

function lineKind(item: string) {
  if (/^[а-е]\)/u.test(item)) return 'choice';
  if (/^(уровень|ключ)\b/iu.test(item)) return 'label';
  if (item.length <= 48 && !/[.!?…]$/u.test(item) && !/\d/u.test(item)) return 'label';
  return 'text';
}

function Sheet({ items }: { items: string[] }) {
  return (
    <div className={styles.sheet}>
      {items.map((item, index) => {
        const kind = lineKind(item);
        const className = kind === 'choice' ? styles.sheet__choice : kind === 'label' ? styles.sheet__label : undefined;
        return (
          <p key={`${index}-${item}`} className={className}>{item}</p>
        );
      })}
    </div>
  );
}

function formatElapsed(ms: number, precise: boolean) {
  const seconds = Math.max(0, ms) / 1000;
  if (seconds < 1 && !precise) return 'меньше секунды';
  if (seconds < 60) {
    if (precise && seconds < 10) return `${seconds.toFixed(1).replace('.', ',')} с`;
    return `${Math.max(1, Math.floor(seconds))} с`;
  }
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return rest ? `${minutes} мин ${rest} с` : `${minutes} мин`;
}

function Elapsed({ startedAt }: { startedAt: number }) {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setMs(performance.now() - startedAt), 250);
    return () => window.clearInterval(timer);
  }, [startedAt]);
  return <>{formatElapsed(ms, false)}</>;
}

interface DashboardProps {
  onUpload: () => void;
  onTool: (tool: HomeAction, result: { title: string; items: string[] }) => void;
  onAttach: (card: HomeToolCard) => Promise<void>;
}

const nextId = () => Math.random().toString(36).slice(2, 10);

export const Dashboard = memo(function Dashboard({ onUpload, onTool, onAttach }: DashboardProps) {
  const fieldId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stopRef = useRef<{ stop: (mode?: 'send' | 'cancel') => void } | null>(null);
  const baseRef = useRef('');
  const busyRef = useRef(false);
  const mounted = useRef(true);
  const restoreAllowed = useRef(true);
  const refreshGen = useRef(0);
  const threadIdRef = useRef(readOpenChat());
  const titleRef = useRef('');
  const messagesRef = useRef<ChatMessage[]>([]);
  const [value, setValue] = useState('');
  const [recording, setRecording] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [threads, setThreads] = useState<ChatSummary[]>([]);
  const [threadId, setThreadId] = useState(() => threadIdRef.current);
  const [threadTitle, setThreadTitle] = useState('');
  const [ready, setReady] = useState(() => !threadIdRef.current);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [awaitingReply, setAwaitingReply] = useState(false);
  const [cardState, setCardState] = useState<Record<string, 'busy' | 'done'>>({});
  const [cardError, setCardError] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<HomeToolCard | null>(null);
  const engine = useAssistantEngine();
  titleRef.current = threadTitle;
  messagesRef.current = messages;

  const resizeField = useCallback(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, 140)}px`;
  }, []);
  const applyChat = useCallback((chat: OpenedChat) => {
    threadIdRef.current = chat.id;
    rememberOpenChat(chat.id);
    setThreadId(chat.id);
    setThreadTitle(chat.title);
    setMessages(chat.messages);
    setAwaitingReply(chatReplyPending(chat.id));
    setThreads((current) => {
      const summary = { id: chat.id, title: chat.title, updatedAt: chat.updatedAt };
      return [summary, ...current.filter((item) => item.id !== chat.id)];
    });
  }, []);
  const refresh = useCallback(async (id: string) => {
    const gen = ++refreshGen.current;
    let chat: OpenedChat | null = null;
    try {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        consumeChatDirty(id);
        const thread = await readChat(id);
        if (!mounted.current || gen !== refreshGen.current || threadIdRef.current !== id) return;
        chat = openedFrom(thread);
        if (!consumeChatDirty(id)) break;
      }
    } catch (error) {
      if (mounted.current && gen === refreshGen.current && threadIdRef.current === id) {
        setHistoryError(error instanceof Error ? error.message : 'Не удалось открыть чат.');
      }
      return;
    }
    if (!chat || !mounted.current || gen !== refreshGen.current || threadIdRef.current !== id) return;
    applyChat(chat);
  }, [applyChat]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => () => stopRef.current?.stop('cancel'), []);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages, awaitingReply]);
  useEffect(() => { resizeField(); }, [resizeField, value]);
  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeChatSaved((id) => {
      if (threadIdRef.current === id) void refresh(id);
    });
    const origin = threadIdRef.current;
    void (async () => {
      try {
        await waitForChatWrites();
        if (!active) return;
        const items = await listChats();
        if (!active) return;
        setThreads(items);
        if (!restoreAllowed.current || threadIdRef.current !== origin) return;
        if (origin && items.some((item) => item.id === origin)) {
          if (chatReplyPending(origin)) setAwaitingReply(true);
          await refresh(origin);
        } else if (origin) {
          threadIdRef.current = '';
          rememberOpenChat('');
          setThreadId('');
        }
      } catch (error) {
        if (active) setHistoryError(error instanceof Error ? error.message : 'Не удалось загрузить историю чатов.');
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => { active = false; unsubscribe(); };
  }, [refresh]);

  const noteSaved = useCallback((id: string) => {
    if (!mounted.current) return;
    setThreads((current) => {
      const found = current.find((item) => item.id === id);
      const next = { id, title: found?.title || titleRef.current || 'Новый чат', updatedAt: new Date().toISOString() };
      return [next, ...current.filter((item) => item.id !== id)];
    });
  }, []);
  const submit = useCallback((text: string, hinted?: HomeAction) => {
    const prompt = text.trim();
    if (!prompt || busyRef.current) {
      if (!prompt) field.current?.focus();
      return;
    }
    busyRef.current = true;
    restoreAllowed.current = false;
    refreshGen.current += 1;
    setValue('');
    const provider = currentEngine();
    const startedAt = performance.now();
    const userKey = nextId();
    const prior = conversationContext(messagesRef.current.filter((message): message is ChatView => message.role !== 'thinking'));
    setMessages((current) => [...current, { id: userKey, role: 'user', text: prompt }, { id: nextId(), role: 'thinking', provider, startedAt }]);
    void (async () => {
      let thread = threadIdRef.current;
      let saveFailed = false;
      const reportSave = (error: unknown) => {
        saveFailed = true;
        if (!mounted.current) return;
        setHistoryError(error instanceof Error ? error.message : 'Не удалось сохранить сообщение.');
      };
      if (!thread) {
        try {
          const created = await startStoredChat(prompt);
          thread = created.id;
          threadIdRef.current = created.id;
          rememberOpenChat(created.id);
          if (mounted.current) {
            setThreadId(created.id);
            setThreadTitle(created.title);
            setThreads((current) => [created, ...current.filter((item) => item.id !== created.id)]);
          }
        } catch (error) {
          reportSave(error);
        }
      }
      if (thread) {
        markChatReplyPending(thread);
        try {
          const savedUserId = await saveChatMessage(thread, { role: 'user', text: prompt });
          if (mounted.current) {
            setMessages((current) => current.map((message) => message.id === userKey ? { ...message, id: savedUserId } : message));
            noteSaved(thread);
          }
        } catch (error) {
          reportSave(error);
        }
      }
      try {
        const answer = await askHomeAssistant(prompt, hinted, prior || undefined);
        const elapsedMs = Math.round(performance.now() - startedAt);
        const view: ChatView = answer.kind === 'card'
          ? { id: nextId(), role: 'card', card: answer.card, elapsedMs }
          : {
            id: nextId(), role: 'assistant', title: answer.title, items: answer.items, tool: answer.tool,
            provider: answer.provider, elapsedMs, ...(answer.notice ? { notice: answer.notice } : {}),
          };
        const draft: ChatMessageDraft = view.role === 'card'
          ? { role: 'card', elapsedMs, card: view.card }
          : {
            role: 'assistant', title: view.title, items: view.items, tool: view.tool, provider: view.provider, elapsedMs,
            ...(view.notice ? { notice: view.notice } : {}),
          };
        if (mounted.current) {
          setMessages((current) => [...current.filter((message) => message.role !== 'thinking'), view]);
        }
        if (thread) {
          try {
            const savedId = await saveChatMessage(thread, draft);
            if (mounted.current) {
              setMessages((current) => current.map((message) => message.id === view.id ? { ...message, id: savedId } : message));
              noteSaved(thread);
            }
          } catch (error) {
            reportSave(error);
          }
        }
        if (mounted.current && view.role === 'assistant' && view.tool !== 'reply') onTool(view.tool, view);
      } catch (error) {
        const elapsedMs = Math.round(performance.now() - startedAt);
        const reason = error instanceof Error ? error.message : 'Модель сейчас не отвечает.';
        const view: ChatView = { id: nextId(), role: 'assistant', title: 'Не получилось ответить', items: [reason], tool: 'reply', provider, elapsedMs };
        if (mounted.current) {
          setMessages((current) => [...current.filter((message) => message.role !== 'thinking'), view]);
        }
        if (thread) {
          try {
            const savedId = await saveChatMessage(thread, { role: 'assistant', title: view.title, items: view.items, tool: 'reply', provider, elapsedMs });
            if (mounted.current) {
              setMessages((current) => current.map((message) => message.id === view.id ? { ...message, id: savedId } : message));
              noteSaved(thread);
            }
          } catch (saveError) {
            reportSave(saveError);
          }
        }
      } finally {
        if (mounted.current && !saveFailed) setHistoryError('');
        if (thread) clearChatReplyPending(thread);
        if (thread && !mounted.current) notifyChatSaved(thread);
        busyRef.current = false;
      }
    })();
  }, [noteSaved, onTool]);
  const attach = useCallback((id: string, card: HomeToolCard) => {
    if (cardState[id]) return;
    setCardError((current) => ({ ...current, [id]: '' }));
    setCardState((current) => ({ ...current, [id]: 'busy' }));
    onAttach(card)
      .then(() => setCardState((current) => ({ ...current, [id]: 'done' })))
      .catch((error: unknown) => {
        setCardState((current) => {
          const next = { ...current };
          delete next[id];
          return next;
        });
        setCardError((current) => ({
          ...current,
          [id]: error instanceof Error ? error.message : 'Не удалось привязать карточку.',
        }));
      });
  }, [cardState, onAttach]);
  const send = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submit(value);
  }, [submit, value]);
  const press = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit(event.currentTarget.value);
  }, [submit]);
  const toggleVoice = useCallback(() => {
    if (stopRef.current) {
      stopRef.current.stop('send');
      return;
    }
    baseRef.current = value.trim();
    setRecording(true);
    setVoiceStatus('');
    stopRef.current = startListening({
      onText: (text) => {
        const base = baseRef.current;
        setValue(text ? (base ? `${base} ${text}` : text) : base);
      },
      onStatus: setVoiceStatus,
      onEnd: () => {
        stopRef.current = null;
        setRecording(false);
      },
    });
  }, [value]);
  const clearTranscript = useCallback(() => {
    refreshGen.current += 1;
    threadIdRef.current = '';
    rememberOpenChat('');
    setThreadId('');
    setThreadTitle('');
    setMessages([]);
    setAwaitingReply(false);
    setCardState({});
    setCardError({});
    setDraft(null);
  }, []);
  const startFresh = useCallback(() => {
    if (busyRef.current) return;
    restoreAllowed.current = false;
    clearTranscript();
    setHistoryOpen(false);
    setReady(true);
    field.current?.focus();
  }, [clearTranscript]);
  const openThread = useCallback(async (id: string) => {
    if (busyRef.current) return;
    if (id === threadIdRef.current) {
      setHistoryOpen(false);
      return;
    }
    restoreAllowed.current = false;
    setHistoryOpen(false);
    setHistoryError('');
    setCardState({});
    setCardError({});
    setDraft(null);
    setAwaitingReply(false);
    setMessages([]);
    setReady(false);
    threadIdRef.current = id;
    setThreadId(id);
    await refresh(id);
    if (mounted.current) setReady(true);
  }, [refresh]);
  const removeThread = useCallback(async (id: string) => {
    setHistoryError('');
    try {
      await removeStoredChat(id);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Не удалось удалить чат.');
      return;
    }
    setThreads((current) => current.filter((item) => item.id !== id));
    if (threadIdRef.current === id) {
      restoreAllowed.current = false;
      clearTranscript();
      setReady(true);
    }
  }, [clearTranscript]);
  const writing = messages.some((message) => message.role === 'thinking');
  const showPending = awaitingReply && !writing;
  const chatting = messages.length > 0 || showPending;

  return (
    <section className={styles.home} aria-labelledby="home-title">
      <div className={styles.home__top}>
        <p className={styles.home__date}>{taskMastheadDate}</p>
        <div className={styles.home__topActions}>
          {(chatting || threadId) && (
            <button className={styles.home__ghost} type="button" disabled={writing} onClick={startFresh}>Новый чат</button>
          )}
          <button className={styles.home__ghost} type="button" onClick={() => setHistoryOpen(true)}>
            <OutlineIcon name="clock" size={16} />
            История
          </button>
        </div>
      </div>
      <div className={styles.home__stage} data-chat={chatting || undefined}>
        {!chatting && !ready && (
          <>
            <h1 id="home-title" className={styles.home__title}>UrokAI</h1>
            <p className={styles.home__lead} role="status">Открываю чат…</p>
          </>
        )}
        {!chatting && ready && (
          <>
            <span className={styles.home__mark} aria-hidden="true">
              <svg viewBox="0 0 48 48" width="34" height="34">
                <path fill="#fff" d="M23.2 13.2C19.4 10.6 14.6 9.6 9.2 10.2c-.9.1-1.7.9-1.7 1.8v21.4c0 1 .9 1.7 1.8 1.5 5-1.1 9-.2 13.1 2.5.4.3.8.1.8-.4V14.4c0-.5-.3-.9-.8-1.2Z" />
                <path fill="#fff" d="M24.8 13.2C28.6 10.6 33.4 9.6 38.8 10.2c.9.1 1.7.9 1.7 1.8v21.4c0 1-.9 1.7-1.8 1.5-5-1.1-9-.2-13.1 2.5-.4.3-.8.1-.8-.4V14.4c0-.5.3-.9.8-1.2Z" />
              </svg>
            </span>
            <h1 id="home-title" className={styles.home__title}>Чем могу помочь сегодня?</h1>
            <p className={styles.home__lead}>Создавайте материалы, задания, проверяйте работы<br />и экономьте время на рутине.</p>
          </>
        )}
        {chatting && <h1 id="home-title" className={styles.home__chatTitle}>{threadTitle || 'UrokAI'}</h1>}
        {chatting && (
          <div className={styles.thread} ref={scroller} aria-live="polite">
            {messages.map((message) => message.role === 'thinking' ? (
              <p key={message.id} className={styles.think} role="status">
                <span /><span /><span />
                Думаю · <Elapsed startedAt={message.startedAt} /> · {engineLabel(message.provider)}
              </p>
            ) : message.role === 'user' ? (
              <p key={message.id} className={styles.bubble_user}>{message.text}</p>
            ) : message.role === 'card' ? (
              <article key={message.id} className={styles.card} aria-label={homeTools[message.card.tool]}>
                <p className={styles.card__tool}>{homeTools[message.card.tool]}</p>
                <p className={styles.model}>{engineLabel(message.card.provider)} · выполнен за {formatElapsed(message.elapsedMs, true)}</p>
                {message.card.notice && <p className={styles.model}>{message.card.notice}</p>}
                <h2>{message.card.title}</h2>
                {message.card.items.length > 0 && <Sheet items={message.card.items} />}
                <div className={styles.card__actions}>
                  <button className={styles.card__action} type="button" disabled={Boolean(cardState[message.id])}
                    onClick={() => attach(message.id, message.card)}>
                    {cardState[message.id] === 'busy' ? 'Сохраняем…' : cardState[message.id] === 'done' ? 'Сохранено' : 'Принять'}
                  </button>
                  <button className={styles.card__edit} type="button" onClick={() => setDraft(message.card)}>Редактировать</button>
                </div>
                {cardError[message.id] && <p className={styles.card__error} role="alert">{cardError[message.id]}</p>}
              </article>
            ) : (
              <article key={message.id} className={styles.bubble_assistant}>
                <p className={styles.model}>{engineLabel(message.provider)} · выполнен за {formatElapsed(message.elapsedMs, true)}</p>
                {message.notice && <p className={styles.model}>{message.notice}</p>}
                <h2>{message.title}</h2>
                {message.items.length > 0 && <Sheet items={message.items} />}
                {message.tool !== 'reply' && (
                  <p className={styles.tool}>Инструмент: {homeTools[message.tool]}</p>
                )}
              </article>
            ))}
            {showPending && (
              <p className={styles.think} role="status"><span /><span /><span />Думаю…</p>
            )}
          </div>
        )}
        <form className={styles.composer} onSubmit={send}>
          <label className={styles.composer__label} htmlFor={fieldId}>Запрос</label>
          <textarea id={fieldId} ref={field} className={styles.composer__field} rows={2} maxLength={4000} enterKeyHint="send"
            placeholder="Напишите, что нужно сделать..." value={value}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) => setValue(event.currentTarget.value)} onKeyDown={press} />
          <div className={styles.composer__tools}>
            <div className={styles.composer__start}>
              <button className={styles.composer__plus} type="button" aria-label="Загрузить материалы" onClick={onUpload}>
                <OutlineIcon name="plus" size={20} />
              </button>
              <SelectField
                label="Модель"
                variant="pill"
                size="sm"
                align="start"
                side="top"
                value={engine}
                onChange={(next) => {
                  if (next === 'ollama' || next === 'yandex') setAssistantEngine(next);
                }}
                options={[
                  { value: 'ollama', label: 'Локальная' },
                  { value: 'yandex', label: 'Облачная' },
                ]}
              />
            </div>
            <div className={styles.composer__actions}>
              <button className={styles.composer__mic} type="button" aria-pressed={recording}
                aria-label={recording ? 'Остановить запись' : 'Голосовой ввод'} onClick={toggleVoice}>
                <OutlineIcon name="mic" size={20} />
              </button>
              <button className={styles.composer__send} type="submit" aria-label="Отправить" disabled={!value.trim() || writing}>
                <OutlineIcon name="arrow" size={20} />
              </button>
            </div>
          </div>
          {voiceStatus && <p className={styles.composer__status} role="status">{voiceStatus}</p>}
        </form>
        {historyError && <p className={styles.home__note} role="alert">{historyError}</p>}
        {ready && !chatting && (
          <div className={styles.suggestions} role="group" aria-label="Быстрые запросы">
            {suggestions.map(({ label, prompt, tool, icon }) => (
              <button key={label} className={styles.suggestions__chip} type="button" onClick={() => submit(prompt, tool)}>
                <OutlineIcon name={icon} size={16} />
                {label}
              </button>
            ))}
            <button className={styles.suggestions__chip} type="button" onClick={() => field.current?.focus()}>
              <OutlineIcon name="sparkle" size={16} />
              Другое
            </button>
          </div>
        )}
      </div>
      {historyOpen && (
        <ChatHistoryDialog
          threads={threads}
          currentId={threadId}
          busy={writing}
          error={historyError}
          onOpen={(id) => { void openThread(id); }}
          onDelete={(id) => { void removeThread(id); }}
          onClose={() => setHistoryOpen(false)}
        />
      )}
      {draft && <WorkEditor card={draft} onClose={() => setDraft(null)} onSave={onAttach} />}
    </section>
  );
});

function WorkEditor({ card, onClose, onSave }: {
  card: HomeToolCard;
  onClose: () => void;
  onSave: (card: HomeToolCard) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(card.title);
  const [body, setBody] = useState(card.items.join('\n'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);
  const close = () => { dialog.current?.close(); onClose(); };
  const save = async () => {
    const items = body.split('\n').map((line) => line.trim()).filter(Boolean);
    const nextTitle = title.trim() || card.title;
    setBusy(true);
    setError('');
    try {
      await onSave({
        ...card,
        title: nextTitle,
        items,
        sections: [{ title: nextTitle, items }],
        slides: items.map((line) => ({ title: line, body: '' })),
      });
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Не удалось сохранить работу.');
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialog} className={styles.editor} aria-labelledby="work-editor-title"
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <h2 id="work-editor-title">Редактирование</h2>
      <label>Название<input value={title} maxLength={180} onChange={(event) => setTitle(event.currentTarget.value)} /></label>
      <label>Содержание<textarea value={body} rows={10} onChange={(event) => setBody(event.currentTarget.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <div>
        <button type="button" onClick={close} disabled={busy}>Выйти без изменений</button>
        <button type="button" onClick={() => void save()} disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
      </div>
    </dialog>
  );
}
