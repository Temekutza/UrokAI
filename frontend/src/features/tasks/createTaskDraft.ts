import { demoDate } from '../../shared/demoDate';
import { comparisonCriteria, comparisonQuestions } from './mockTasks';
import { gradeOf } from '../sections/school';
import { defaultCriteria, type TaskDraft, type TaskRequest, type TaskTemplate, type TaskType } from './types';

const comparisonTopic = /сравнен\p{L}*\s+дроб/iu;
const suggestedDate = new Date(Date.parse(demoDate) + 5 * 86_400_000).toISOString().slice(0, 10);

const instructions: Record<TaskType, string> = {
  homework: 'Запишите ответы и поясните ход выполнения.',
  test: 'Ответьте на каждый вопрос. Для заданий с объяснением сформулируйте краткий ответ.',
  assessment: 'Выполните задания самостоятельно. Покажите ход решения и проверьте ответы.',
  cards: 'Выполните задания по карточкам. На каждой запишите один ответ.',
};

function createDraft(request: TaskRequest, title: string, description: string): TaskDraft {
  const { className, subject, type, level } = request;
  const criteria = type === 'test' ? ['Дан ответ на каждый вопрос', 'Ответы соответствуют формулировкам вопросов'] : defaultCriteria;
  return { title, topic: request.topic || title, description, className, subject, type, level, criteria: [...criteria], dueDate: suggestedDate, status: 'draft' };
}

export function draftFromTemplate(template: TaskTemplate, request: TaskRequest): TaskDraft {
  const title = request.topic ? `${template.title} · ${request.topic}`.slice(0, 100) : template.title;
  return createDraft({ ...request, type: template.id }, title, template.description);
}

const fractionQuestions = [
  'Запишите дробью три части из восьми равных частей целого.',
  'Сравните 2/3 и 3/4, приведя дроби к общему знаменателю.',
  'Сократите 12/18 до несократимого вида.',
  'Вычислите 3/7 + 2/7.',
  'Вычислите 5/6 − 1/3.',
  'Какая часть квадрата останется незакрашенной, если закрасить 3/8?',
  'Преобразуйте 7/4 в смешанное число.',
  'Расположите 1/2, 2/5 и 3/4 по возрастанию.',
  'Найдите 3/5 от 20 и запишите ход решения.',
  'Придумайте задачу, в которой нужно сложить две дроби.',
];

const weatherQuestions = [
  'Чем погода отличается от климата?',
  'Какие показатели используют для описания погоды?',
  'Каким прибором измеряют атмосферное давление?',
  'Почему на побережье разница между летней и зимней температурами обычно меньше?',
  'Назовите три фактора, влияющих на климат местности.',
  'Как меняется температура воздуха в горах с увеличением высоты?',
  'Объясните, как образуются осадки.',
  'Как по дневнику наблюдений найти среднюю температуру недели?',
  'Какие сведения помогают составить прогноз погоды на завтра?',
  'Почему по одному необычно тёплому дню нельзя судить об изменении климата?',
];

const grammarQuestions = [
  'Найдите подлежащее и сказуемое в предложении «По небу плывут облака».',
  'Укажите части речи в предложении «Тихий ветер качал деревья».',
  'Составьте простое предложение с однородными членами.',
  'Объясните, где необходимо поставить запятую между частями сложного предложения.',
  'Измените повествовательное предложение так, чтобы оно стало вопросительным.',
  'Придумайте предложение с обращением и расставьте знаки препинания.',
];

const generalQuestions = [
  'Дайте определение основному понятию темы.',
  'Объясните, где это знание пригодится на практике.',
  'Приведите пример и обоснуйте, почему он подходит.',
  'Приведите контрпример и объясните отличие.',
  'Сопоставьте два понятия, которые часто путают в этой теме.',
  'Составьте короткую схему, объясняющую основную идею.',
  'Предложите задачу по теме и запишите её решение.',
  'Найдите типичную ошибку и объясните, как её избежать.',
  'Придумайте вопрос, на который нельзя ответить одним словом.',
  'Разберите сложный случай по шагам.',
  'Сформулируйте правило и укажите, в каких случаях оно применяется.',
  'Опишите, как можно проверить свой вывод.',
  'Подготовьте короткое объяснение для ученика младшего класса.',
  'Найдите связь темы с другим разделом предмета.',
  'Назовите источник, по которому можно проверить определение.',
  'Объясните, почему выбранный пример нельзя считать исключением.',
  'Запишите два наблюдения и выведите из них правило.',
  'Проверьте, меняется ли ответ при изменении одного условия.',
  'Составьте задание для одноклассника и критерий проверки ответа.',
  'Подведите итог в двух предложениях.',
];

const levelInstructions = {
  basic: 'Начните с определения или простого примера.',
  advanced: 'Сравните примеры и обоснуйте вывод.',
  challenge: 'Разберите исключение или придумайте собственный пример и проверьте его.',
} as const;

const primaryQuestions = [
  'Рассмотрите пример по теме вместе с учителем. Назовите, что на нём показано.',
  'Нарисуйте свой пример и подпишите его.',
  'Объясните однокласснику, что вы узнали.',
  'Сравните два примера. Назовите одно сходство и одно различие.',
  'Придумайте короткий вопрос по рисунку и ответьте на него.',
  'Покажите ещё один способ объяснить свой ответ.',
  'Проверьте ответ на новом примере.',
];

export function blankTaskDraft(request: TaskRequest): TaskDraft {
  return { ...createDraft(request, request.topic, ''), criteria: [], dueDate: '', items: [] };
}

export function formatTaskDescription(items: readonly string[], intro: string, type: TaskType): string {
  const body = items.map((text, index) => (type === 'cards' ? 'Карточка ' : '') + (index + 1) + '. ' + text).join('\n');
  return [intro, body].filter(Boolean).join('\n\n');
}

export function readTaskContent(draft: TaskDraft): { items: readonly string[]; intro: string } {
  if (draft.items) return { items: draft.items, intro: draft.instructions ?? '' };
  const text = draft.description.trim();
  const numbered = [...text.matchAll(/^(?:Карточка )?\d+[.)][ \t]+/gmu)];
  if (!numbered.length) return { items: text ? [text] : [], intro: '' };
  return {
    intro: text.slice(0, numbered[0]?.index).trim(),
    items: numbered.map((marker, index) => text.slice(marker.index + marker[0].length, numbered[index + 1]?.index).trim()),
  };
}

export function draftFromRequest(request: TaskRequest): TaskDraft {
  const { topic, type, level } = request;
  const title = topic;
  const compareFractions = request.subject === 'Математика' && comparisonTopic.test(topic);
  const primary = gradeOf(request.className) > 0 && gradeOf(request.className) <= 4;
  const questions = primary ? primaryQuestions : compareFractions ? [...comparisonQuestions, ...fractionQuestions] : /дроб/iu.test(topic) ? fractionQuestions
    : /климат|погод/iu.test(topic) ? weatherQuestions
    : /синтаксис|част[ия]м? речи/iu.test(topic) ? grammarQuestions : generalQuestions;
  const count = level === 'basic' ? 3 : level === 'advanced' ? 5 : 7;
  const items = [...new Set([...questions, ...generalQuestions])].slice(0, count);
  const intro = compareFractions && !primary ? '' : instructions[type] + ' ' + levelInstructions[level];
  return {
    ...createDraft(request, title, formatTaskDescription(items, intro, type)),
    items,
    instructions: intro,
    ...(compareFractions && !primary && { criteria: [...comparisonCriteria] }),
  };
}
