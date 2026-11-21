import { requestAssistant, type AssistantResult } from '../../shared/backend';
import { currentEngine } from '../../shared/engine';

export const homeTools = {
  reply: 'Ответ',
  lesson: 'Подготовить урок',
  test: 'Создать тест',
  worksheet: 'Рабочий лист',
  presentation: 'Презентация',
  review: 'Проверка работ',
  materials: 'Материалы',
  upload: 'Загрузить материалы',
  classes: 'Ученики',
} as const;

export type HomeTool = keyof typeof homeTools;
export type HomeAction = Exclude<HomeTool, 'reply'>;
export type HomeContentTool = 'lesson' | 'test' | 'worksheet' | 'presentation';

export type HomeToolCard = {
  tool: HomeContentTool;
  title: string;
  items: string[];
  sections: { title: string; items: string[] }[];
  slides: { title: string; body: string }[];
  provider: string;
  notice?: string;
};

export type HomeAnswer =
  | { kind: 'card'; card: HomeToolCard }
  | { kind: 'reply'; tool: HomeTool; title: string; items: string[]; provider: string; notice?: string };

const contentTools: readonly HomeContentTool[] = ['lesson', 'test', 'worksheet', 'presentation'];

const isContentTool = (tool: string): tool is HomeContentTool => contentTools.some((name) => name === tool);

const toolNames = Object.keys(homeTools) as HomeTool[];

const instruction = [
  'Ты помощник учителя UrokAI. Отвечай по-русски, коротко и по делу.',
  'Сразу делай то, что просит учитель. Если деталь не указана, выбери разумный школьный вариант и всё равно сделай работу.',
  'Уточняющий вопрос можно добавить только последней строкой, после готового результата.',
  'Первая строка — только одно слово инструмента: reply, lesson, test, worksheet, presentation, review, materials, upload или classes.',
  'reply — просто ответить. lesson — план урока. test — тест. worksheet — рабочий лист.',
  'presentation — презентация. review — проверка работ. materials — библиотека. upload — загрузка файлов. classes — классы.',
  'Со второй строки дай готовый результат: заголовок и пункты, каждый пункт с новой строки.',
  'Пиши обычным русским текстом, как учитель в тетради. Дроби — через косую черту: 1/2, 3/4.',
  'Варианты ответов начинай с русских букв: а), б), в), г).',
  'Не используй markdown, звёздочки, решётки, доллары и формулы LaTeX.',
].join(' ');

export function toolFromPrompt(prompt: string): HomeTool {
  const text = prompt.toLowerCase();
  if (/презентац/.test(text)) return 'presentation';
  if (/рабоч\p{L}*\s+лист/u.test(text)) return 'worksheet';
  if (/тест/.test(text)) return 'test';
  if (/урок/.test(text)) return 'lesson';
  if (/провер/.test(text)) return 'review';
  if (/загруз/.test(text)) return 'upload';
  if (/класс/.test(text)) return 'classes';
  if (/материал/.test(text)) return 'materials';
  return 'reply';
}

function asTool(value: string): HomeTool | null {
  const name = value.toLowerCase().replace(/[^a-z]/g, '');
  return toolNames.find((tool) => tool === name) ?? null;
}

export function readHomeAnswer(prompt: string, result: AssistantResult, hinted?: HomeTool): { tool: HomeTool; title: string; items: string[] } {
  const lines = [result.title, ...result.items].flatMap((line) => line.split('\n')).map((line) => line.trim()).filter(Boolean);
  const tagged = lines[0] ? asTool(lines[0]) : null;
  const body = (tagged ? lines.slice(1) : lines).filter((line) => !asTool(line));
  const title = (body[0] ?? result.title).replace(/^#+\s*/u, '').slice(0, 180) || 'Ответ';
  const items = (body.length > 1 ? body.slice(1) : []).slice(0, 12);
  return { tool: hinted ?? tagged ?? toolFromPrompt(prompt), title: title.slice(0, 180), items: items.slice(0, 12) };
}

export function cardDescription(card: HomeToolCard): string {
  const sections = card.sections.length ? card.sections : [{ title: homeTools[card.tool], items: card.items }];
  return sections
    .map((section) => `${section.title}\n${section.items.map((line, index) => `${index + 1}. ${line}`).join('\n')}`)
    .join('\n\n')
    .slice(0, 4000);
}

function cardFrom(tool: HomeContentTool, result: AssistantResult): HomeToolCard {
  const named = result.tool && isContentTool(result.tool) ? result.tool : tool;
  const sections = result.sections ?? [];
  const slides = result.slides ?? [];
  const items = result.items.length ? result.items : sections.flatMap((section) => section.items);
  return {
    tool: named,
    title: result.title,
    items,
    sections,
    slides,
    provider: result.provider,
    ...(result.notice ? { notice: result.notice } : {}),
  };
}

export async function askHomeAssistant(prompt: string, hinted?: HomeTool, history?: string): Promise<HomeAnswer> {
  const engine = currentEngine();
  const tool = hinted ?? toolFromPrompt(prompt);
  const context = history?.trim() || undefined;
  if (isContentTool(tool)) {
    const result = await requestAssistant(prompt, engine, context, undefined, tool);
    return { kind: 'card', card: cardFrom(tool, result) };
  }
  const result = await requestAssistant(`${instruction}\n\nЗапрос учителя: ${prompt}`, engine, context);
  return {
    kind: 'reply',
    ...readHomeAnswer(prompt, result, hinted),
    provider: result.provider,
    ...(result.notice ? { notice: result.notice } : {}),
  };
}
