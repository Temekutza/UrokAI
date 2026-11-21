import { plainLines, plainText } from './plainText';

export type AssistantEngine = 'ollama' | 'yandex';

const tokenKey = 'urokai.session';

const readStoredToken = () => {
  try {
    const current = localStorage.getItem(tokenKey);
    if (current) return current;
    const legacy = sessionStorage.getItem(tokenKey);
    if (legacy) {
      localStorage.setItem(tokenKey, legacy);
      return legacy;
    }
  } catch { /* хранилище недоступно */ }
  return '';
};

export const sessionToken = (): string => readStoredToken();

export const saveSessionToken = (token: string) => {
  localStorage.setItem(tokenKey, token);
  try { sessionStorage.removeItem(tokenKey); } catch { /* старый ключ уже удалён */ }
};

export const clearSessionToken = () => {
  try {
    localStorage.removeItem(tokenKey);
    sessionStorage.removeItem(tokenKey);
  } catch { /* сессия уже закрыта */ }
};

export function readSessionAccount(): {
  id: string; role: 'teacher' | 'student'; name: string; studentId: string; classId: string;
} | null {
  const token = readStoredToken();
  const body = token.split('.')[0];
  if (!body) return null;
  try {
    const payload = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/'))) as {
      id?: string; role?: string; name?: string; studentId?: string; classId?: string; exp?: number;
    };
    if (!payload.id || (payload.role !== 'teacher' && payload.role !== 'student')) return null;
    if (typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()) return null;
    return {
      id: payload.id,
      role: payload.role,
      name: payload.name ?? '',
      studentId: payload.studentId ?? '',
      classId: payload.classId ?? '',
    };
  } catch {
    return null;
  }
}

const withAuth = (headers?: HeadersInit) => {
  const next = new Headers(headers);
  const token = sessionToken();
  if (token) next.set('Authorization', `Bearer ${token}`);
  return next;
};

export const endSession = async () => {
  const headers = withAuth();
  clearSessionToken();
  await fetch('/api/auth/logout', { method: 'POST', headers }).catch(() => undefined);
};

export type AssistantSection = { title: string; items: string[] };
export type AssistantSlide = { title: string; body: string };

export type AssistantResult = {
  title: string;
  items: string[];
  provider: string;
  steps: string[];
  text?: string;
  tool?: string;
  notice?: string;
  sections?: AssistantSection[];
  slides?: AssistantSlide[];
};

const GATEWAY_FAILURES = new Set([502, 503, 504]);

const readFailure = async (response: Response): Promise<never> => {
  const failed = await response.json().catch(() => null) as { detail?: string } | null;
  if (typeof failed?.detail === 'string') throw new Error(failed.detail);
  throw new Error(GATEWAY_FAILURES.has(response.status)
    ? 'Сервер перезапускается или временно недоступен. Повторите через минуту.'
    : 'Модель сейчас не отвечает.');
};

const readSections = (value: unknown): AssistantSection[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((section) => {
    if (!section || typeof section !== 'object') return [];
    const record = section as { title?: unknown; items?: unknown };
    const title = plainText(typeof record.title === 'string' ? record.title : '');
    const items = plainLines(Array.isArray(record.items) ? record.items.map(String).join('\n') : '');
    return title && items.length ? [{ title, items }] : [];
  });
};

const readSlides = (value: unknown): AssistantSlide[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((slide) => {
    if (!slide || typeof slide !== 'object') return [];
    const record = slide as { title?: unknown; body?: unknown };
    const title = plainText(typeof record.title === 'string' ? record.title : '');
    const body = plainText(typeof record.body === 'string' ? record.body : '');
    return title || body ? [{ title: title || 'Слайд', body }] : [];
  });
};

const readAssistant = async (response: Response, engine: AssistantEngine): Promise<AssistantResult> => {
  if (!response.ok) return readFailure(response);
  const body = await response.json() as Partial<AssistantResult>;
  if (!body.title || !Array.isArray(body.items)) throw new Error('Модель вернула пустой ответ.');
  const provider = body.provider ?? engine;
  const result: AssistantResult = {
    title: plainText(body.title) || 'Ответ',
    items: plainLines(body.items.map(String).join('\n')),
    provider,
    steps: Array.isArray(body.steps) ? body.steps.map(String) : [],
  };
  if (typeof body.notice === 'string' && body.notice.trim()) result.notice = body.notice.trim();
  if (typeof body.text === 'string') result.text = plainLines(body.text).join('\n');
  if (typeof body.tool === 'string') result.tool = body.tool;
  const sections = readSections(body.sections);
  const slides = readSlides(body.slides);
  if (sections.length) result.sections = sections;
  if (slides.length) result.slides = slides;
  return result;
};

export const requestAssistant = async (
  prompt: string,
  engine: AssistantEngine,
  context?: string,
  signal?: AbortSignal,
  tool?: 'lesson' | 'test' | 'worksheet' | 'presentation',
): Promise<AssistantResult> => {
  const response = await fetch('/api/assistant', {
    method: 'POST',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      prompt,
      provider: engine,
      ...(context ? { context } : {}),
      ...(tool ? { tool } : {}),
    }),
    ...(signal ? { signal } : {}),
  });
  return readAssistant(response, engine);
};

export const requestPicture = async (
  prompt: string,
  engine: AssistantEngine,
): Promise<{ title: string; image: string }> => {
  const response = await fetch('/api/draw', {
    method: 'POST',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prompt, provider: engine }),
  });
  if (!response.ok) return readFailure(response);
  const body = await response.json() as { title?: unknown; image?: unknown };
  const encoded = typeof body.image === 'string' ? body.image.trim() : '';
  if (!/^[A-Za-z0-9+/=]+$/.test(encoded)) throw new Error('Картинка не получилась.');
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : 'Иллюстрация';
  return { title, image: `data:image/jpeg;base64,${encoded}` };
};

export const requestDocument = async (
  prompt: string,
  engine: AssistantEngine,
  files: readonly File[],
  signal?: AbortSignal,
): Promise<AssistantResult> => {
  const body = new FormData();
  for (const file of files) body.append('file', file);
  body.set('prompt', prompt);
  body.set('provider', engine);
  const response = await fetch('/api/documents', { method: 'POST', body, ...(signal ? { signal } : {}) });
  return readAssistant(response, engine);
};

export type BuiltPresentation = { name: string; url: string };

const readDeck = async (response: Response): Promise<BuiltPresentation> => {
  if (!response.ok) return readFailure(response);
  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/)?.[1];
  const name = encoded ? decodeURIComponent(encoded) : 'urokai.pptx';
  return { name, url: URL.createObjectURL(blob) };
};

export const requestPresentation = async (
  prompt: string,
  engine: AssistantEngine,
  files: readonly File[],
): Promise<BuiltPresentation> => {
  const body = new FormData();
  for (const file of files) body.append('file', file);
  body.set('prompt', prompt);
  body.set('provider', engine);
  return readDeck(await fetch('/api/compose', { method: 'POST', body }));
};

export const requestSlideDeck = async (
  prompt: string,
  engine: AssistantEngine,
  slides: readonly AssistantSlide[],
  draw = false,
): Promise<BuiltPresentation> => {
  const body = new FormData();
  body.set('prompt', prompt);
  body.set('provider', engine);
  body.set('slides', JSON.stringify({ title: prompt, slides }));
  if (draw) body.set('draw', '1');
  return readDeck(await fetch('/api/compose', { method: 'POST', body }));
};

export const checkSubmission = async (
  answer: string,
  scan: File | undefined,
  criteria: readonly string[],
  engine: AssistantEngine,
): Promise<AssistantResult> => {
  const rules = criteria.length ? criteria.join('; ') : 'соответствие заданию, ход решения, итоговый ответ';
  const prompt = `Проверь ученическую работу. Критерии: ${rules}. Напиши, что верно и что нужно исправить. Оценку цифрой не ставь.`;
  if (scan) {
    const note = answer ? `${prompt}\n\nТекст, который ученик написал рядом со сканом:\n${answer}` : prompt;
    return requestDocument(note, engine, [scan]);
  }
  return requestAssistant(prompt, engine, answer);
};

export type CabinetFileItem = {
  id: number;
  name: string;
  kind: string;
  size: number;
  mediaType: string;
};

export const listCabinetFiles = async (): Promise<CabinetFileItem[]> => {
  const response = await fetch('/api/files', { headers: withAuth() });
  if (!response.ok) return readFailure(response);
  const body = await response.json() as { items?: { id: number; name: string; kind: string; size: number; media_type?: string }[] };
  return (body.items ?? []).map((item) => ({
    id: item.id,
    name: item.name,
    kind: item.kind,
    size: item.size,
    mediaType: item.media_type ?? 'application/octet-stream',
  }));
};

export const deleteCabinetFile = async (id: number): Promise<void> => {
  const response = await fetch(`/api/files/${id}`, { method: 'DELETE', headers: withAuth() });
  if (!response.ok) return readFailure(response);
};

export const cabinetFileUrl = (id: number): string => `/api/files/${id}`;

export type StoredSubmission = {
  id: string;
  student: string;
  studentId?: string;
  className: string;
  title: string;
  subject?: string;
  assignmentId?: string;
  teacherId?: string;
  receivedAt?: string;
  submittedAt?: string;
  uploadStatus?: 'DRAFT' | 'SUBMITTED';
  status: 'pending' | 'completed' | 'recheck';
  draftSaved?: boolean;
  grade: 1 | 2 | 3 | 4 | 5 | null;
  comment?: string;
  criteria?: ReviewDraftCriteria;
  annotations?: ReviewDraftAnnotation[];
  suggestedGrade?: 1 | 2 | 3 | 4 | 5 | null;
  suggestedReason?: string;
  processingStatus?: 'UPLOADED' | 'RECOGNIZING' | 'VISION_SERVICE_UNAVAILABLE' | 'VISION_TIMEOUT'
    | 'MODEL_NOT_LOADED' | 'RECOGNITION_INVALID_OUTPUT' | 'NEEDS_BETTER_IMAGE'
    | 'NEEDS_HUMAN_REVIEW' | 'DRAFT_READY' | 'FAILED';
  recognition?: { transcription?: string };
  reviewIssues?: { explanation?: string; verification_status?: string }[];
  files?: StoredSubmissionFile[];
};

export type StoredSubmissionFile = {
  id: number;
  clientId?: string;
  name: string;
  mediaType: string;
  size: number;
  pageOrder?: number;
  sourceType?: 'camera' | 'gallery' | 'files';
  sha256?: string;
  width?: number;
  height?: number;
  processingStatus?: 'READY';
  qualityWarnings?: string[];
  transform?: Record<string, unknown>;
};

type ReviewDraftCriteria = { id: string; label: string; result: 'teacher' | 'match' | 'missing'; teacherDecision?: 'accepted' | 'rejected' }[];
type ReviewDraftAnnotation = { id: string; x: number; y: number; width: number; height: number; label: string; criterionId?: string; status: 'pending' | 'reviewed' | 'accepted' | 'dismissed' };

export const listStoredSubmissions = async (): Promise<StoredSubmission[]> => {
  const response = await fetch('/api/submissions', { headers: withAuth() });
  if (!response.ok) return readFailure(response);
  const body = await response.json() as { items?: StoredSubmission[] };
  return body.items ?? [];
};

export const uploadSubmission = (
  body: FormData,
  onProgress: (percent: number) => void,
): Promise<StoredSubmission> => new Promise((resolve, reject) => {
  const request = new XMLHttpRequest();
  request.open('POST', '/api/submissions');
  const token = sessionToken();
  if (token) request.setRequestHeader('Authorization', `Bearer ${token}`);
  request.upload.onprogress = (event) => {
    if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
  };
  request.onload = () => {
    if (request.status >= 200 && request.status < 300) {
      resolve(JSON.parse(request.responseText) as StoredSubmission);
      return;
    }
    let detail = 'Работу не удалось сохранить';
    try {
      const payload = JSON.parse(request.responseText) as { detail?: string };
      if (payload.detail) detail = payload.detail;
    } catch { /* ответ без текста */ }
    reject(new Error(detail));
  };
  request.onerror = () => reject(new Error('Сервер не ответил'));
  request.send(body);
});

export const createSubmissionDraft = async (
  assignmentId: string,
  comment: string,
  idempotencyKey: string,
): Promise<StoredSubmission> => {
  const response = await fetch('/api/submissions/drafts', {
    method: 'POST',
    headers: withAuth({
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    }),
    body: JSON.stringify({ assignmentId, comment }),
  });
  if (!response.ok) return readFailure(response);
  return response.json() as Promise<StoredSubmission>;
};

export type SubmissionAttachmentInput = {
  file: File;
  clientId: string;
  pageOrder: number;
  sourceType: 'camera' | 'gallery' | 'files';
  width?: number;
  height?: number;
  qualityWarnings: readonly string[];
  transform: Record<string, unknown>;
};

export const uploadSubmissionAttachment = (
  submissionId: string,
  input: SubmissionAttachmentInput,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<StoredSubmissionFile> => new Promise((resolve, reject) => {
  const request = new XMLHttpRequest();
  request.open('POST', `/api/submissions/${encodeURIComponent(submissionId)}/attachments`);
  const token = sessionToken();
  if (token) request.setRequestHeader('Authorization', `Bearer ${token}`);
  request.setRequestHeader('Idempotency-Key', input.clientId);
  const body = new FormData();
  body.set('file', input.file);
  body.set('client_id', input.clientId);
  body.set('page_order', String(input.pageOrder));
  body.set('source_type', input.sourceType);
  if (input.width !== undefined) body.set('width', String(input.width));
  if (input.height !== undefined) body.set('height', String(input.height));
  body.set('quality_warnings', JSON.stringify(input.qualityWarnings));
  body.set('transform', JSON.stringify(input.transform));
  request.upload.onprogress = (event) => {
    if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
  };
  request.onload = () => {
    if (request.status >= 200 && request.status < 300) {
      resolve(JSON.parse(request.responseText) as StoredSubmissionFile);
      return;
    }
    let detail = 'Страницу не удалось загрузить';
    try {
      const payload = JSON.parse(request.responseText) as { detail?: string };
      if (payload.detail) detail = payload.detail;
    } catch { /* ответ без текста */ }
    reject(new Error(detail));
  };
  request.onerror = () => reject(new Error('Сеть недоступна. Повторите загрузку этой страницы.'));
  request.onabort = () => reject(new DOMException('Загрузка отменена', 'AbortError'));
  const abort = () => request.abort();
  signal?.addEventListener('abort', abort, { once: true });
  request.onloadend = () => signal?.removeEventListener('abort', abort);
  request.send(body);
});

export const updateSubmissionDraft = async (
  submissionId: string,
  comment: string,
  orderedFileIds: readonly number[],
): Promise<StoredSubmission> => {
  const response = await fetch(`/api/submissions/${encodeURIComponent(submissionId)}/draft`, {
    method: 'PATCH',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ comment, orderedFileIds }),
  });
  if (!response.ok) return readFailure(response);
  return response.json() as Promise<StoredSubmission>;
};

export const removeSubmissionAttachment = async (
  submissionId: string,
  fileId: number,
): Promise<void> => {
  const response = await fetch(
    `/api/submissions/${encodeURIComponent(submissionId)}/attachments/${fileId}`,
    { method: 'DELETE', headers: withAuth() },
  );
  if (!response.ok) return readFailure(response);
};

export const finalizeSubmission = async (submissionId: string): Promise<StoredSubmission> => {
  const response = await fetch(`/api/submissions/${encodeURIComponent(submissionId)}/finalize`, {
    method: 'POST',
    headers: withAuth(),
  });
  if (!response.ok) return readFailure(response);
  return response.json() as Promise<StoredSubmission>;
};

export type StoredGrade = {
  id: string;
  studentId: string;
  student?: string;
  subject: string;
  title: string;
  teacherId: string;
  grade: 1 | 2 | 3 | 4 | 5;
  gradedAt: string;
};

export const listJournalGrades = async (): Promise<StoredGrade[]> => {
  const response = await fetch('/api/grades', { headers: withAuth() });
  if (!response.ok) return readFailure(response);
  const body = await response.json() as { items?: StoredGrade[] };
  return body.items ?? [];
};

export const saveStoredSubmission = async (id: string, changes: Record<string, unknown>): Promise<void> => {
  const response = await fetch(`/api/submissions/${id}`, {
    method: 'PATCH',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(changes),
  });
  if (!response.ok) return readFailure(response);
};

export const checkStoredSubmission = async (id: string): Promise<StoredSubmission> => {
  const send = () => fetch(`/api/submissions/${encodeURIComponent(id)}/check`, {
    method: 'POST',
    headers: withAuth(),
  });
  let response = await send();
  if (GATEWAY_FAILURES.has(response.status)) {
    await new Promise((resolve) => setTimeout(resolve, 5000));
    response = await send();
  }
  if (!response.ok) return readFailure(response);
  return response.json() as Promise<StoredSubmission>;
};

export type StoredAssignment = {
  id: string;
  title: string;
  description: string;
  className: string;
  classId?: string;
  dueDate: string;
  subject?: string;
  type?: 'homework' | 'test' | 'assessment' | 'cards';
  level?: string;
  status: 'published' | 'inProgress' | 'draft' | 'completed';
  criteria?: string[];
  items?: string[];
  instructions?: string;
  topic?: string;
  teacherId?: string;
};

export const listAssignments = async (): Promise<StoredAssignment[]> => {
  const response = await fetch('/api/assignments', { headers: withAuth() });
  if (!response.ok) return readFailure(response);
  const body = await response.json() as { items?: StoredAssignment[] };
  return body.items ?? [];
};

export const saveAssignment = async (task: StoredAssignment): Promise<void> => {
  const response = await fetch(`/api/assignments/${encodeURIComponent(task.id)}`, {
    method: 'PUT',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(task),
  });
  if (!response.ok) return readFailure(response);
};

export const deleteAssignment = async (id: string): Promise<void> => {
  const response = await fetch(`/api/assignments/${encodeURIComponent(id)}`, { method: 'DELETE', headers: withAuth() });
  if (!response.ok) return readFailure(response);
};

export type ChatSummary = { id: string; title: string; updatedAt: string };

export type ChatCardPayload = {
  tool: 'lesson' | 'test' | 'worksheet' | 'presentation';
  title: string;
  items: string[];
  sections: AssistantSection[];
  slides: AssistantSlide[];
  provider: string;
  notice?: string;
  draw?: boolean;
};

export type ChatRecord =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'assistant'; title: string; items: string[]; tool: string; provider: string; elapsedMs: number; notice?: string; image?: string }
  | { id: string; role: 'card'; elapsedMs: number; card: ChatCardPayload };

export type ChatThread = ChatSummary & { messages: ChatRecord[] };

export type ChatMessageDraft =
  | { role: 'user'; text: string }
  | { role: 'assistant'; title: string; items: string[]; tool: string; provider: string; elapsedMs: number; notice?: string; image?: string }
  | { role: 'card'; elapsedMs: number; card: ChatCardPayload };

const contentTools = new Set(['lesson', 'test', 'worksheet', 'presentation']);

const linesOf = (value: unknown) => (
  Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : []
);

const summaryOf = (value: unknown): ChatSummary | null => {
  if (!value || typeof value !== 'object') return null;
  const record = value as { id?: unknown; title?: unknown; updatedAt?: unknown };
  if (typeof record.id !== 'string' || !record.id) return null;
  return {
    id: record.id,
    title: typeof record.title === 'string' && record.title.trim() ? record.title.trim() : 'Новый чат',
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
  };
};

const cardOf = (value: unknown): ChatCardPayload | null => {
  if (!value || typeof value !== 'object') return null;
  const card = value as Partial<ChatCardPayload>;
  if (typeof card.tool !== 'string' || !contentTools.has(card.tool) || typeof card.title !== 'string' || !card.title.trim()) return null;
  const parsed: ChatCardPayload = {
    tool: card.tool as ChatCardPayload['tool'],
    title: card.title.trim(),
    items: linesOf(card.items),
    sections: readSections(card.sections),
    slides: readSlides(card.slides),
    provider: typeof card.provider === 'string' ? card.provider : '',
  };
  if (typeof card.notice === 'string' && card.notice.trim()) parsed.notice = card.notice.trim();
  if (card.draw === true) parsed.draw = true;
  return parsed;
};

const recordOf = (value: unknown): ChatRecord | null => {
  if (!value || typeof value !== 'object') return null;
  const record = value as {
    id?: unknown; role?: unknown; text?: unknown; title?: unknown; items?: unknown;
    tool?: unknown; provider?: unknown; elapsedMs?: unknown; notice?: unknown; image?: unknown; card?: unknown;
  };
  const id = typeof record.id === 'string' || typeof record.id === 'number' ? String(record.id) : '';
  if (!id) return null;
  const elapsedMs = typeof record.elapsedMs === 'number' && Number.isFinite(record.elapsedMs) ? Math.max(0, record.elapsedMs) : 0;
  if (record.role === 'user' && typeof record.text === 'string' && record.text.trim()) {
    return { id, role: 'user', text: record.text.trim() };
  }
  if (record.role === 'assistant' && typeof record.title === 'string' && record.title.trim()) {
    const parsed: ChatRecord = {
      id, role: 'assistant', title: record.title.trim(), items: linesOf(record.items),
      tool: typeof record.tool === 'string' ? record.tool : 'reply',
      provider: typeof record.provider === 'string' ? record.provider : '', elapsedMs,
    };
    const notice = typeof record.notice === 'string' && record.notice.trim() ? record.notice.trim() : '';
    const image = typeof record.image === 'string' && record.image.startsWith('data:image/jpeg;base64,') ? record.image : '';
    return { ...parsed, ...(notice ? { notice } : {}), ...(image ? { image } : {}) };
  }
  if (record.role === 'card') {
    const card = cardOf(record.card);
    return card ? { id, role: 'card', elapsedMs, card } : null;
  }
  return null;
};

export const listChats = async (): Promise<ChatSummary[]> => {
  const response = await fetch('/api/chats', { headers: withAuth() });
  if (!response.ok) return readFailure(response);
  const body = await response.json() as { items?: unknown };
  if (!Array.isArray(body.items)) return [];
  return body.items.flatMap((item) => {
    const summary = summaryOf(item);
    return summary ? [summary] : [];
  });
};

export const createChat = async (title: string): Promise<ChatSummary> => {
  const response = await fetch('/api/chats', {
    method: 'POST',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ title }),
  });
  if (!response.ok) return readFailure(response);
  const summary = summaryOf(await response.json());
  if (!summary) throw new Error('Не удалось создать чат.');
  return summary;
};

export const readChat = async (id: string): Promise<ChatThread> => {
  const response = await fetch(`/api/chats/${encodeURIComponent(id)}`, { headers: withAuth() });
  if (response.status === 404) throw new Error('Чат не найден.');
  if (!response.ok) return readFailure(response);
  const body = await response.json() as { messages?: unknown };
  const summary = summaryOf(body);
  if (!summary || !Array.isArray(body.messages)) throw new Error('Не удалось прочитать чат.');
  return {
    ...summary,
    messages: body.messages.flatMap((item) => {
      const record = recordOf(item);
      return record ? [record] : [];
    }),
  };
};

export const appendChatMessage = async (id: string, draft: ChatMessageDraft): Promise<ChatRecord> => {
  const response = await fetch(`/api/chats/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    headers: withAuth({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(draft),
  });
  if (!response.ok) return readFailure(response);
  const record = recordOf(await response.json());
  if (!record) throw new Error('Не удалось сохранить сообщение.');
  return record;
};

export const deleteChat = async (id: string): Promise<void> => {
  const response = await fetch(`/api/chats/${encodeURIComponent(id)}`, { method: 'DELETE', headers: withAuth() });
  if (!response.ok) return readFailure(response);
};
