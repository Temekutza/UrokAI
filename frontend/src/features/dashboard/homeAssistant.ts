import { requestAssistant, requestPicture, type AssistantResult } from '../../shared/backend';
import { currentEngine } from '../../shared/engine';
import { briefOf } from './clarify';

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
  draw?: boolean;
};

export type HomeAnswer =
  | { kind: 'card'; card: HomeToolCard }
  | { kind: 'reply'; tool: HomeTool; title: string; items: string[]; provider: string; notice?: string; image?: string };

const contentTools: readonly HomeContentTool[] = ['lesson', 'test', 'worksheet', 'presentation'];

const isContentTool = (tool: string): tool is HomeContentTool => contentTools.some((name) => name === tool);

const toolNames = Object.keys(homeTools) as HomeTool[];

const instruction = [
  'Ты помощник учителя UrokAI. Отвечай по-русски, коротко и по делу.',
  'Тему, предмет и класс бери только из запроса и диалога. Ничего не выдумывай и не подставляй сам.',
  'Если нет класса, предмета или темы, ничего не готовь. Не задавай лишних вопросов: нужны только эти три поля, остальное учитель допишет сам.',
  '«Любая тема» — не тема. Не предлагай свои темы и не подставляй математику.',
  'Если класс, предмет и тема уже есть в диалоге, не спрашивай их снова и сразу пиши работу.',
  'Если учитель назвал номер пункта, пиши только этот пункт и сохрани класс, предмет и тему.',
  'Рабочий лист без материала урока не делай.',
  'Если всё понятно, сразу делай то, что просит учитель.',
  'Первая строка — только одно слово инструмента: reply, lesson, test, worksheet, presentation, review, materials, upload или classes.',
  'reply — просто ответить. lesson — план урока. test — тест. worksheet — рабочий лист.',
  'presentation — презентация. review — проверка работ. materials — библиотека. upload — загрузка файлов. classes — классы.',
  'Со второй строки дай готовый результат: заголовок и пункты, каждый пункт с новой строки.',
  'У теста сразу пиши правильные ответы: последняя строка начинается со слова «Ключ:».',
  'Пиши обычным русским текстом, как учитель в тетради. Дроби — через косую черту: 1/2, 3/4.',
  'Варианты ответов начинай с русских букв: а), б), в), г).',
  'Не используй markdown, звёздочки, решётки, доллары и формулы LaTeX.',
].join(' ');

const pictureRequest = /картинк|иллюстрац|нарисуй|рисунок|(?:сгенерир\p{L}*|создай|сделай).{0,30}(?:изображен|фото)/iu;

export function asksForPicture(prompt: string): boolean {
  const text = prompt.toLowerCase();
  if (/презентац/.test(text)) return false;
  return pictureRequest.test(text);
}

const drawRequest = /(?:нарисуй\p{L}*|сгенерир\p{L}*)|(?:сделай\p{L}*|создай\p{L}*)(?:\s+\p{L}+){0,1}\s+(?:картинк\p{L}*|иллюстрац\p{L}*|изображен\p{L}*)/iu;

export function asksToDraw(prompt: string): boolean {
  return drawRequest.test(prompt);
}

const orders = /подготов(?:ь|ить)|созда(?:й|ть)|состав(?:ь|ить)|сдела(?:й|ть)|сгенерируй|собери|придумай|нарисуй|хочу|нужен|нужна|нужно|нужны|надо|давай/u;
const questionStart = /^(?:почему|зачем|как|что|какой|какая|какие|какое|сколько|когда|где|кто|можно ли|объясни|расскажи)(?![\p{L}])/u;

/** Вопрос по сделанному, а не просьба что-то создать: «Почему презентация без картинок?». */
export function isQuestion(prompt: string): boolean {
  const text = prompt.trim().toLowerCase();
  if (orders.test(text)) return false;
  return text.endsWith('?') || questionStart.test(text);
}

export function toolFromPrompt(prompt: string): HomeTool {
  if (isQuestion(prompt)) return 'reply';
  const text = prompt.toLowerCase();
  if (/презентац/.test(text)) return 'presentation';
  if (/рабоч\p{L}*\s+лист/u.test(text)) return 'worksheet';
  if (/тест/.test(text)) return 'test';
  if (/урок/.test(text) || /подготов\p{L}*\s+тем|составь\s+тем|тем[ауеи]\s+по\b/u.test(text)) return 'lesson';
  if (/провер/.test(text)) return 'review';
  if (/загруз/.test(text)) return 'upload';
  if (/класс/.test(text) && !/классн/.test(text)) return 'classes';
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

function cardFrom(tool: HomeContentTool, result: AssistantResult, draw = false): HomeToolCard {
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
    ...(draw ? { draw: true } : {}),
  };
}

export async function askHomeAssistant(
  prompt: string,
  hinted?: HomeTool,
  history?: string,
  options: { followUp?: boolean; lessonInChat?: boolean; confirmed?: boolean } = {},
): Promise<HomeAnswer> {
  const engine = currentEngine();
  const tool = hinted ?? toolFromPrompt(prompt);
  const context = history?.trim() || undefined;
  if (isContentTool(tool)) {
    if (!options.confirmed) {
      return { kind: 'reply', tool, ...briefOf(tool, prompt, Boolean(options.lessonInChat), history ?? ''), provider: 'local' };
    }
    const result = await requestAssistant(prompt, engine, context, undefined, tool);
    return { kind: 'card', card: cardFrom(tool, result, tool === 'presentation' && asksToDraw(prompt)) };
  }
  if (!hinted && asksForPicture(prompt)) {
    try {
      const picture = await requestPicture(prompt, engine);
      return {
        kind: 'reply',
        tool: 'reply',
        title: picture.title,
        items: [],
        provider: engine === 'yandex' ? 'yandex-art' : engine,
        image: picture.image,
      };
    } catch (error) {
      const denied = error instanceof Error && error.message.includes('не может рисовать');
      if (engine !== 'yandex' || !denied) throw error;
      const picture = await requestPicture(prompt, 'ollama');
      return {
        kind: 'reply',
        tool: 'reply',
        title: picture.title,
        items: [],
        provider: 'ollama',
        image: picture.image,
        notice: 'Ключ Яндекса картинки не рисует, поэтому иллюстрация сделана локально.',
      };
    }
  }
  const result = await requestAssistant(`${instruction}\n\nЗапрос учителя: ${prompt}`, engine, context);
  return {
    kind: 'reply',
    ...readHomeAnswer(prompt, result, hinted),
    provider: result.provider,
    ...(result.notice ? { notice: result.notice } : {}),
  };
}
