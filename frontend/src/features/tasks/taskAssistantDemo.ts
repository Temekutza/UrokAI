import { draftFromRequest, readTaskContent } from './createTaskDraft';
import { comparisonCriteria } from './mockTasks';
import type { TaskReference, TaskRequest } from './types';

export interface TaskSuggestion {
  title: string;
  kind: 'items' | 'criteria';
  entries: string[];
}

const easierFractions = [
  'Сравните пары дробей с одинаковыми знаменателями: 1/5 и 3/5, 2/7 и 6/7.',
  'Запишите, какая дробь больше: 2/9 или 5/9. Объясните ответ одним предложением.',
];
const harderFractions = [
  'Расположите 3/4, 5/6 и 7/12 по возрастанию. Покажите ход решения.',
  'Придумайте дробь между 1/3 и 1/2 и объясните, почему она подходит.',
];

export function demoTaskSuggestion(request: TaskRequest, prompt: string, context: {
  items: readonly string[];
  criteria: readonly string[];
  references: readonly TaskReference[];
}): TaskSuggestion | undefined {
  const topic = request.topic || 'тема задания';
  const fractions = request.subject === 'Математика' && /дроб/iu.test(topic);
  const criteria = /критер|оценив/iu.test(prompt);
  const harder = /сложн|повыш|усложн/iu.test(prompt);
  const easier = /проще|прост|легче|упрост/iu.test(prompt);
  const usingMaterial = /материал|файл|источник/iu.test(prompt);
  const reference = context.references.find(({ details }) => details?.trim());
  if (usingMaterial && !criteria && !reference) return undefined;

  const candidates = criteria
    ? fractions ? [...comparisonCriteria, 'Соблюдает порядок дробей и записывает знаки сравнения без ошибок']
      : ['Использует понятия по теме «' + topic + '»', 'Приводит пример и поясняет свой вывод', 'Проверяет ответ и исправляет ошибки']
    : usingMaterial && reference ? [reference.details ?? '']
      : fractions ? harder ? harderFractions : easierFractions
        : easier ? ['Назовите два понятия по теме «' + topic + '».', 'Подберите один пример по теме «' + topic + '» и объясните его своими словами.']
          : harder ? ['Сравните два разных подхода к теме «' + topic + '» и обоснуйте, когда подходит каждый из них.',
            'Придумайте нестандартный пример по теме «' + topic + '» и проверьте, выполняется ли в нём изученное правило.']
            : [...readTaskContent(draftFromRequest({ ...request, level: 'challenge' })).items,
              'Сформулируйте вопрос по теме «' + topic + '» и ответьте на него.'];

  const current = criteria ? context.criteria : context.items;
  const entries = candidates.filter((entry) => entry.trim() && !current.some((text) => text.trim() === entry)).slice(0, 2);
  if (!entries.length) return undefined;

  const title = criteria ? 'Добавить критерии оценивания'
    : usingMaterial ? 'Добавить задание из материала'
      : entries.length === 1 ? 'Добавить задание'
        : easier ? 'Добавить два задания попроще' : harder ? 'Добавить два задания посложнее' : 'Добавить два задания';
  return { title, kind: criteria ? 'criteria' : 'items', entries };
}

