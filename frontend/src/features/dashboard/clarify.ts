import type { ChatView } from './chatHistory';
import type { HomeContentTool } from './homeAssistant';

export const CLARIFY_TITLE = 'Уточните детали';
export const BRIEF_TITLE = 'Проверьте карточку';

const briefTitle = (title: string) => title === BRIEF_TITLE || title === CLARIFY_TITLE;

const contentTools: readonly HomeContentTool[] = ['lesson', 'test', 'worksheet', 'presentation'];

export const isContentToolName = (value: string): value is HomeContentTool => contentTools.some((tool) => tool === value);

const fillerStem = /^(?:подготов|создав?|создай|состав|сдела|сгенерир|генерир|нужн|надо|хочу|помог|пожалуйст|урок|тест|контрольн|рабоч|презентац|класс|ученик|школьник|какой|какую|какое|любой|любую|любое|любая|нибудь|выбор|выбер|начальн|младш|старш|нов(?:ый|ую|ое|ой)|пункт|давай|возьм|бер[её]м|только|подтверж)/u;
const fillerWord = /^(?:мне|нам|для|про|на|по|и|а|с|же|ещё|еще|лист|кл|нужен|нужна|нужно|тема|тему|темы|теме|темой|темами|предмет|предмету|предмета|материал|материала|материалы|материалов)$/u;
const fillerOrdinal = /^(?:перв|втор|трет|четв[её]рт|пят|шест|седьм|восьм|девят|десят|одиннадцат)(?:ый|ом|ого|ому|ым|ой|ая|ое|ые|ых)$/u;
const openTopicRequest = /люб(?:ую|ая|ое|ой)\s+тем|тем\p{L}*\s+на\s+выбор|сам(?:а)?\s+выбер|как(?:ую|ой)(?:-|\s)?нибудь\s+тем|по\s+любой\s+теме/iu;

export function lacksTopic(prompt: string): boolean {
  const words = prompt.toLowerCase().match(/\p{L}+/gu) ?? [];
  return !words.some((word) => word.length >= 3 && !fillerStem.test(word) && !fillerWord.test(word) && !fillerOrdinal.test(word));
}

export function lacksGrade(prompt: string): boolean {
  return !gradeOf(prompt);
}

export function asksOpenTopic(prompt: string): boolean {
  return openTopicRequest.test(prompt) && lacksTopic(prompt);
}

export type Missing = { topic: boolean; grade: boolean; openTopic: boolean };

/** Класс и тема обязательны. «Любая тема» темой не считается: список тем сервис не придумывает. */
export function missingDetails(prompt: string): Missing {
  const openTopic = asksOpenTopic(prompt);
  return { topic: openTopic || lacksTopic(prompt), grade: lacksGrade(prompt), openTopic };
}

export const needsClarification = (missing: Missing) => missing.topic || missing.grade;

export function mentionsSources(prompt: string): boolean {
  return /наработк|референс|шаблон|картинк|иллюстрац|конспект|файл|материал/iu.test(prompt);
}

export function hasLessonMaterial(prompt: string, lessonInChat: boolean): boolean {
  return lessonInChat || /материал|конспект|презентац|файл|наработк|приложен|в диалоге/iu.test(prompt);
}

const noun: Record<HomeContentTool, string> = {
  test: 'тест',
  lesson: 'урок',
  worksheet: 'рабочий лист',
  presentation: 'презентация',
};

const topicQuestion: Record<HomeContentTool, string> = {
  test: 'По какому предмету и на какую тему урока нужен тест?',
  lesson: 'По какому предмету и на какую тему урок?',
  worksheet: 'По какому предмету и на какую тему урока рабочий лист?',
  presentation: 'На какую тему урока и по какому предмету презентация?',
};

const example = (tool: HomeContentTool, missing: Missing) => {
  if (missing.topic && missing.grade) {
    return {
      test: '«6 класс, биология, клетка»',
      lesson: '«7 класс, история, Петровские реформы»',
      worksheet: '«5 класс, русский язык, падежи, конспект урока»',
      presentation: '«8 класс, география, климат России, наработок нет»',
    }[tool];
  }
  return missing.grade ? '«6 класс»' : '«биология, клетка»';
};

export function clarification(
  tool: HomeContentTool,
  missing: Missing = { topic: true, grade: true, openTopic: false },
  options: { worksheet?: boolean; sources?: boolean } = {},
): { title: string; items: string[] } {
  const items: string[] = [];
  if (options.worksheet) {
    items.push('Рабочий лист отдельно от материалов урока не собирается.');
    items.push('Укажите конспект, презентацию или файл этого урока.');
  }
  if (missing.topic || missing.grade) {
    const need = [missing.topic ? 'тему урока' : '', missing.grade ? 'класс' : ''].filter(Boolean).join(' и ');
    items.push(`Чтобы подготовить ${noun[tool]}, нужны ${need}. Предмет и тему я не выбираю сам.`);
    if (missing.openTopic) items.push('«Любая тема» не подходит: напишите предмет и тему своими словами.');
    if (missing.topic) items.push(topicQuestion[tool]);
    if (missing.grade) items.push('Для какого класса? От ступени зависят сами задания: начальные, 5–9 или старшие.');
  }
  if (options.sources && tool === 'test') {
    items.push('Есть наработки? Напишите, взять их за основу, дополнить или не использовать.');
  }
  if (tool === 'test' && (missing.topic || missing.grade)) items.push('Ответы к тесту подготовлю сразу вместе с вопросами.');
  items.push(`Ответьте одним сообщением, например: ${example(tool, missing)}.`);
  return { title: CLARIFY_TITLE, items };
}

export type PendingClarification = { tool: HomeContentTool; request: string };

/** Последний ход помощника был уточняющим вопросом: следующий ответ учителя дополняет прежний запрос. */
const subjectStems: { name: string; stem: RegExp }[] = [
  { name: 'Литературное чтение', stem: /литературн\p{L}*/iu },
  { name: 'Русский язык', stem: /русск\p{L}*/iu },
  { name: 'Окружающий мир', stem: /окружающ\p{L}*/iu },
  { name: 'Английский язык', stem: /английск\p{L}*/iu },
  { name: 'Математика', stem: /математик\p{L}*/iu },
  { name: 'История', stem: /истори\p{L}*/iu },
  { name: 'География', stem: /географ\p{L}*/iu },
  { name: 'Биология', stem: /биолог\p{L}*/iu },
  { name: 'Физика', stem: /физик\p{L}*/iu },
  { name: 'ИЗО', stem: /изобразительн\p{L}*/iu },
];

type DialogueTurn = { role: 'teacher' | 'assistant'; text: string };

export function dialogueTurns(history: string): DialogueTurn[] {
  const body = history.replace(/^Предыдущий диалог:\s*/u, '').trim();
  if (!body) return [];
  const turns: DialogueTurn[] = [];
  for (const part of body.split(/\n\n(?=Учитель:|Помощник:)/u)) {
    if (part.startsWith('Учитель:')) turns.push({ role: 'teacher', text: part.slice('Учитель:'.length).trim() });
    else if (part.startsWith('Помощник:')) turns.push({ role: 'assistant', text: part.slice('Помощник:'.length).trim() });
  }
  return turns;
}

const subjectOf = (text: string) => subjectStems.find(({ stem }) => stem.test(text))?.name ?? '';

const gradeText = (value: string, letter?: string) => {
  const grade = Number(value);
  if (!Number.isInteger(grade) || grade < 1 || grade > 11) return '';
  return letter ? `${grade}${letter.toLocaleUpperCase('ru')} класс` : `${grade} класс`;
};

const classLetter = (letter: string | undefined) => {
  if (!letter || /^[йя]$/iu.test(letter)) return undefined;
  return letter;
};

const explicitGrade = (text: string) => {
  const numbered = text.match(/(\d{1,2})\s*-?\s*([а-яё])?\s*(?:класс|кл(?!\p{L}))/iu);
  const direct = numbered?.[1] ? gradeText(numbered[1], classLetter(numbered[2])) : '';
  if (direct) return direct;
  const named = text.match(/класс\p{L}*\s*[:.—-]?\s*(\d{1,2})\s*-?\s*([а-яё])?(?![\p{L}])/iu);
  const after = named?.[1] ? gradeText(named[1], classLetter(named[2])) : '';
  if (after) return after;
  if (/начальн\p{L}*\s+(?:школ|класс)|для\s+начальн/iu.test(text)) return '1–4 класс';
  if (/старш\p{L}*\s+(?:школ|класс)|для\s+старш/iu.test(text)) return '10–11 класс';
  if (/средн\p{L}*\s+(?:школ|класс)|для\s+средн/iu.test(text)) return '5–9 класс';
  return '';
};

/** Ответ на вопрос «Для какого класса?»: «5», «5В», «5 г», «для 5в», «7.». */
const bareGrade = (piece: string) => {
  const match = piece.trim().match(/^(?:для\s+)?(\d{1,2})\s*-?\s*([а-яё])?[.!?…]?$/iu);
  return match?.[1] ? gradeText(match[1], classLetter(match[2])) : '';
};

const looseGrade = (text: string) => {
  const bare = bareGrade(text);
  if (bare) return bare;
  const lettered = text.trim().match(/^(?:для\s+)?(\d{1,2})-?([а-яё])(?![\p{L}])/iu);
  if (lettered?.[1]) return gradeText(lettered[1], lettered[2]);
  const match = text.trim().match(/^(?:для\s+)?(\d{1,2})\s+(\p{L}{3,})/iu);
  if (!match?.[1] || !match[2]) return '';
  const grade = gradeText(match[1]);
  if (!grade) return '';
  if (/^(?:пункт|пример|задани|вопрос|слайд)/u.test(match[2])) return '';
  return grade;
};

function gradeOf(text: string): string {
  const named = explicitGrade(text);
  if (named) return named;
  for (const piece of text.split(/[:\n,;]/u)) {
    const loose = looseGrade(piece.trim());
    if (loose) return loose;
  }
  return '';
}

const topicWords = (text: string) => {
  let cleaned = text;
  for (const { stem } of subjectStems) cleaned = cleaned.replace(stem, ' ');
  cleaned = cleaned.replace(/\d{1,2}\s*-?\s*[а-яё]?\s*(?:класс|кл(?!\p{L}))/giu, ' ');
  cleaned = cleaned.replace(/класс\p{L}*\s*\d{1,2}\s*-?\s*[а-яё]?(?![\p{L}])/giu, ' ');
  cleaned = cleaned.replace(/(?:^|\s)\d{1,2}(?=\s+\p{L})/gu, ' ');
  const words = cleaned.match(/\p{L}{3,}/gu) ?? [];
  return words.filter((word) => {
    const lower = word.toLocaleLowerCase('ru');
    return !fillerStem.test(lower) && !fillerWord.test(lower) && !fillerOrdinal.test(lower);
  });
};

const titled = (value: string) => value.charAt(0).toLocaleUpperCase('ru') + value.slice(1);

/** Служебные строки карточки темой не являются. */
const topicSource = (text: string) => text
  .split(/\nУже согласованный текст/u)[0]
  ?.split('\n')
  .filter((line) => !/не\s+переспрашивай/iu.test(line))
  .join('\n') ?? text;

const topicOf = (text: string) => {
  const quoted = topicSource(text).match(/(?:по\s+теме|тема(?:\s+урока)?)\s*[«"]([^»"]+)[»"]/iu);
  const inner = quoted?.[1]?.trim();
  if (inner) return titled(inner);
  const words = topicWords(topicSource(text));
  if (!words.length) return '';
  return titled(words.join(' '));
};

const pointOf = (text: string) => {
  const named = text.match(/пункт\p{L}*\s*(\d{1,2})/iu);
  if (named?.[1]) return Number(named[1]);
  const picked = text.match(/(?:^|\s)(?:давай|возьми|бер[её]м|только)\s+(\d{1,2})\b/iu);
  return picked?.[1] ? Number(picked[1]) : 0;
};

const numberedLine = (text: string, point: number) => {
  const line = text.split('\n').map((item) => item.trim()).find((item) => new RegExp(`^${point}[.)]\\s+\\S`).test(item));
  return line ? line.replace(/^\d+[.)]\s+/, '').trim() : '';
};

const cleanMaterial = (text: string) => {
  const lines = text.split('\n').map((item) => item.trim()).filter(Boolean);
  const body = lines.filter((line, index) => !(index === 0 && /класс/iu.test(line) && /тема/iu.test(line)));
  return body.join('\n').slice(0, 1500);
};

const briefTurn = (text: string) => {
  const first = text.split('\n', 1)[0]?.trim() ?? '';
  return first === BRIEF_TITLE || first === CLARIFY_TITLE;
};

function agreedMaterial(history: string, prompt: string): string {
  const point = pointOf(prompt);
  if (!point) return '';
  const turns = dialogueTurns(history);
  let lastAssistant = -1;
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    if (turn?.role === 'assistant' && !briefTurn(turn.text)) {
      lastAssistant = index;
      break;
    }
  }
  if (lastAssistant < 0) return '';
  const assistant = turns[lastAssistant]?.text ?? '';
  let previousTeacher = '';
  for (let index = lastAssistant - 1; index >= 0; index -= 1) {
    if (turns[index]?.role === 'teacher') {
      previousTeacher = turns[index]?.text ?? '';
      break;
    }
  }
  if (pointOf(previousTeacher) === point) return cleanMaterial(assistant);
  for (let index = lastAssistant; index >= 0; index -= 1) {
    const turn = turns[index];
    if (!turn || turn.role !== 'assistant' || briefTurn(turn.text)) continue;
    const line = numberedLine(turn.text, point);
    if (line) return line;
  }
  return '';
}

const latestFact = (texts: readonly string[], pick: (text: string) => string) => {
  for (let index = texts.length - 1; index >= 0; index -= 1) {
    const found = pick(texts[index] ?? '');
    if (found) return found;
  }
  return '';
};

export type BriefFacts = { topic: string; grade: string; subject: string; material: string };

/** Класс, предмет и тема из всего диалога, а не из последней команды. */
export function factsFrom(prompt: string, history = ''): BriefFacts {
  const teachers = dialogueTurns(history).flatMap((turn) => turn.role === 'teacher' ? [turn.text] : []);
  const texts = [...teachers, prompt];
  return {
    topic: latestFact(texts, topicOf),
    grade: latestFact(texts, gradeOf),
    subject: latestFact(texts, subjectOf),
    material: agreedMaterial(history, prompt),
  };
}

const shown = (value: string) => value || 'не указано';

/** Карточка только с нужными полями. Уже названные в диалоге класс, предмет и тема подставлены. */
export function briefOf(tool: HomeContentTool, prompt: string, lessonInChat = false, history = ''): { title: string; items: string[] } {
  const facts = factsFrom(prompt, history);
  const topicLabel = tool === 'lesson' || tool === 'worksheet' ? 'Тема урока' : 'Тема';
  const rows: [string, string][] = [
    [topicLabel, shown(facts.topic)],
    ['Класс', shown(facts.grade)],
    ['Предмет', shown(facts.subject)],
  ];
  if (tool === 'worksheet') rows.push(['Опора', hasLessonMaterial(`${prompt}\n${history}`, lessonInChat) ? 'материал урока есть' : 'не указано']);
  if (facts.material) rows.push(['Материал', facts.material]);
  return { title: BRIEF_TITLE, items: rows.map(([label, value]) => `${label}: ${value}`) };
}

export function briefFields(items: readonly string[]) {
  const fields: Record<string, string> = {};
  for (const line of items) {
    const split = line.match(/^([^:]+):\s*([\s\S]*)$/u);
    if (!split?.[1]) continue;
    const value = (split[2] ?? '').trim();
    fields[split[1].trim()] = value === 'не указано' ? '' : value;
  }
  return fields;
}

export function briefReady(items: readonly string[]) {
  const fields = briefFields(items);
  const topic = fields['Тема урока'] ?? fields['Тема'] ?? '';
  if (!topic || !fields['Класс'] || !fields['Предмет']) return false;
  if ('Опора' in fields && !fields['Опора']) return false;
  return true;
}

const briefNoun: Record<HomeContentTool, string> = {
  test: 'тест',
  lesson: 'урок',
  worksheet: 'рабочий лист',
  presentation: 'презентацию',
};

const tidyField = (value: string) => value.trim().replace(/[.!?…,;]+$/u, '').trim();

const ordinalClass: [RegExp, string][] = [
  [/одиннадцат/iu, '11 класс'],
  [/десят/iu, '10 класс'],
  [/девят/iu, '9 класс'],
  [/восьм/iu, '8 класс'],
  [/седьм/iu, '7 класс'],
  [/шест/iu, '6 класс'],
  [/пят/iu, '5 класс'],
  [/четв/iu, '4 класс'],
  [/трет/iu, '3 класс'],
  [/втор/iu, '2 класс'],
  [/перв/iu, '1 класс'],
];

/** «7», «7.», «7-й» и «7а» становятся фразой, которую понимает и проверка, и модель. */
const spokenClass = (value: string) => {
  const text = tidyField(value);
  if (!text) return '';
  if (/1\s*[–-]\s*4/u.test(text)) return '1–4 класс';
  if (/5\s*[–-]\s*9/u.test(text)) return '5–9 класс';
  if (/10\s*[–-]\s*11/u.test(text)) return '10–11 класс';
  const parsed = gradeOf(text) || gradeOf(`Класс: ${text}`);
  if (parsed) return parsed;
  const ordinal = ordinalClass.find(([stem]) => stem.test(text));
  return ordinal?.[1] ?? text;
};

const spokenSubject = (value: string) => {
  const text = tidyField(value);
  if (!text) return '';
  const known = subjectOf(text);
  if (known && known.toLocaleLowerCase('ru') === text.toLocaleLowerCase('ru')) return known;
  return text.charAt(0).toLocaleUpperCase('ru') + text.slice(1);
};

/** Текст, который уходит в модель после заполнения карточки. */
export function requestFromBrief(tool: HomeContentTool, items: readonly string[]) {
  const fields = briefFields(items);
  const topic = tidyField(fields['Тема урока'] || fields['Тема'] || '');
  const lines = [
    `Подготовь ${briefNoun[tool]} по теме «${topic}».`,
    `Класс: ${spokenClass(fields['Класс'] ?? '')}.`,
    `Предмет: ${spokenSubject(fields['Предмет'] ?? '')}.`,
  ];
  if (fields['Опора']) lines.push(`Опора: ${fields['Опора']}.`);
  if (fields['Материал']) lines.push(`Уже согласованный текст, его и бери за основу, не заменяй тему:\n${fields['Материал']}`);
  lines.push('Класс, предмет и тему не переспрашивай.');
  return lines.join('\n');
}

export function pendingClarification(messages: readonly ChatView[]): PendingClarification | null {
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'assistant' || !briefTitle(last.title) || !isContentToolName(last.tool)) return null;
  const parts: string[] = [];
  let index = messages.length - 2;
  while (index >= 0) {
    const message = messages[index];
    if (!message || message.role !== 'user') break;
    parts.unshift(message.text);
    const before = messages[index - 1];
    if (before && before.role === 'assistant' && briefTitle(before.title)) index -= 2;
    else break;
  }
  return parts.length ? { tool: last.tool, request: parts.join(': ') } : null;
}

export function lessonMaterialInChat(messages: readonly ChatView[]): boolean {
  return messages.some((message) => message.role === 'card' && (message.card.tool === 'lesson' || message.card.tool === 'presentation'));
}
