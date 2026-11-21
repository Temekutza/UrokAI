import {
  appendChatMessage,
  createChat,
  deleteChat,
  type ChatMessageDraft,
  type ChatRecord,
  type ChatSummary,
  type ChatThread,
} from '../../shared/backend';
import { homeTools, type HomeTool, type HomeToolCard } from './homeAssistant';

export type ChatView =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'assistant'; title: string; items: string[]; tool: HomeTool; provider: string; elapsedMs: number; notice?: string; image?: string }
  | { id: string; role: 'card'; card: HomeToolCard; elapsedMs: number };

export type OpenedChat = ChatSummary & { messages: ChatView[] };

const openKey = 'urokai.openChat';
const listeners = new Set<(id: string) => void>();
const dirty = new Set<string>();

let depth = 0;
let idle: Promise<void> = Promise.resolve();
let markIdle: () => void = () => {};
let pendingId = '';

const isHomeTool = (value: string): value is HomeTool => Object.prototype.hasOwnProperty.call(homeTools, value);

export function readOpenChat(): string {
  try {
    return localStorage.getItem(openKey) ?? '';
  } catch {
    return '';
  }
}

export function rememberOpenChat(id: string) {
  try {
    if (id) localStorage.setItem(openKey, id);
    else localStorage.removeItem(openKey);
  } catch {
    /* браузер запретил хранилище */
  }
}

export function conversationContext(messages: readonly ChatView[]): string {
  const lines: string[] = [];
  for (const message of messages) {
    if (message.role === 'user') {
      lines.push(`Учитель: ${message.text}`);
      continue;
    }
    const title = message.role === 'assistant' ? message.title : message.card.title;
    const items = message.role === 'assistant' ? message.items : message.card.items;
    const body = [title, ...items].filter(Boolean).join('\n');
    if (body) lines.push(`Помощник: ${body}`);
  }
  const text = lines.join('\n\n').trim();
  if (!text) return '';
  const capped = text.length > 3500 ? text.slice(-3500) : text;
  return `Предыдущий диалог:\n${capped}`;
}

export function toChatView(record: ChatRecord): ChatView | null {
  if (record.role === 'user') return { id: record.id, role: 'user', text: record.text };
  if (record.role === 'assistant') {
    const view: ChatView = {
      id: record.id,
      role: 'assistant',
      title: record.title,
      items: record.items,
      tool: isHomeTool(record.tool) ? record.tool : 'reply',
      provider: record.provider,
      elapsedMs: record.elapsedMs,
    };
    return {
      ...view,
      ...(record.notice ? { notice: record.notice } : {}),
      ...(record.image ? { image: record.image } : {}),
    };
  }
  return { id: record.id, role: 'card', card: record.card, elapsedMs: record.elapsedMs };
}

export function openedFrom(thread: ChatThread): OpenedChat {
  return {
    id: thread.id,
    title: thread.title,
    updatedAt: thread.updatedAt,
    messages: thread.messages.flatMap((record) => {
      const view = toChatView(record);
      return view ? [view] : [];
    }),
  };
}

export function trackChatWrite<T>(work: Promise<T>): Promise<T> {
  if (depth === 0) {
    idle = new Promise<void>((resolve) => {
      markIdle = resolve;
    });
  }
  depth += 1;
  void work.finally(() => {
    depth -= 1;
    if (depth === 0) markIdle();
  });
  return work;
}

export function waitForChatWrites(): Promise<void> {
  const pending = idle;
  return pending.then(() => (depth > 0 ? waitForChatWrites() : undefined));
}

export function notifyChatSaved(id: string) {
  if (!id) return;
  dirty.add(id);
  for (const listener of [...listeners]) listener(id);
}

export function consumeChatDirty(id: string) {
  return dirty.delete(id);
}

export function subscribeChatSaved(listener: (id: string) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function markChatReplyPending(id: string) {
  pendingId = id;
}

export function clearChatReplyPending(id: string) {
  if (pendingId === id) pendingId = '';
}

export function chatReplyPending(id: string) {
  return Boolean(id) && pendingId === id;
}

export function startStoredChat(title: string): Promise<ChatSummary> {
  return trackChatWrite(createChat(title));
}

export function saveChatMessage(threadId: string, draft: ChatMessageDraft): Promise<string> {
  return trackChatWrite(appendChatMessage(threadId, draft)).then((record) => record.id);
}

export function removeStoredChat(id: string): Promise<void> {
  return trackChatWrite(deleteChat(id));
}
