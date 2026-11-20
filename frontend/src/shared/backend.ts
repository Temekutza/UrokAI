export type AssistantEngine = 'ollama' | 'yandex';

export type AssistantResult = {
  title: string;
  items: string[];
  provider: string;
  steps: string[];
  text?: string;
};

const readFailure = async (response: Response): Promise<never> => {
  const failed = await response.json().catch(() => null) as { detail?: string } | null;
  throw new Error(typeof failed?.detail === 'string' ? failed.detail : 'Модель сейчас не отвечает.');
};

const readAssistant = async (response: Response, engine: AssistantEngine): Promise<AssistantResult> => {
  if (!response.ok) return readFailure(response);
  const body = await response.json() as Partial<AssistantResult>;
  if (!body.title || !Array.isArray(body.items)) throw new Error('Модель вернула пустой ответ.');
  const result: AssistantResult = {
    title: body.title,
    items: body.items.map(String),
    provider: body.provider ?? engine,
    steps: Array.isArray(body.steps) ? body.steps.map(String) : [],
  };
  if (typeof body.text === 'string') result.text = body.text;
  return result;
};

export const requestAssistant = async (
  prompt: string,
  engine: AssistantEngine,
  context?: string,
): Promise<AssistantResult> => {
  const response = await fetch('/api/assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(context ? { prompt, provider: engine, context } : { prompt, provider: engine }),
  });
  return readAssistant(response, engine);
};

export const requestDocument = async (
  prompt: string,
  engine: AssistantEngine,
  files: readonly File[],
): Promise<AssistantResult> => {
  const body = new FormData();
  for (const file of files) body.append('file', file);
  body.set('prompt', prompt);
  body.set('provider', engine);
  const response = await fetch('/api/documents', { method: 'POST', body });
  return readAssistant(response, engine);
};

export type BuiltPresentation = { name: string; url: string };

export const requestPresentation = async (
  prompt: string,
  engine: AssistantEngine,
  files: readonly File[],
): Promise<BuiltPresentation> => {
  const body = new FormData();
  for (const file of files) body.append('file', file);
  body.set('prompt', prompt);
  body.set('provider', engine);
  const response = await fetch('/api/compose', { method: 'POST', body });
  if (!response.ok) return readFailure(response);
  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const encoded = disposition.match(/filename\*=UTF-8''([^;]+)/)?.[1];
  const name = encoded ? decodeURIComponent(encoded) : 'urokai.pptx';
  return { name, url: URL.createObjectURL(blob) };
};

export const checkSubmission = async (
  answer: string,
  scan: File | undefined,
  criteria: readonly string[],
): Promise<AssistantResult> => {
  const rules = criteria.length ? criteria.join('; ') : 'соответствие заданию, ход решения, итоговый ответ';
  const prompt = `Проверь ученическую работу. Критерии: ${rules}. Напиши, что верно, что нужно исправить, и предложи оценку от 2 до 5.`;
  if (scan) {
    const note = answer ? `${prompt}\n\nТекст, который ученик написал рядом со сканом:\n${answer}` : prompt;
    return requestDocument(note, 'yandex', [scan]);
  }
  return requestAssistant(prompt, 'ollama', answer);
};
