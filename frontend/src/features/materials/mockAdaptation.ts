import { adaptationTypes, type AdaptationInput, type AdaptationResult } from './adaptation';

const sizes = { short: 3, standard: 5, extended: 8 } as const;
const sectionTitles = { lesson: 'Ход урока', test: 'Вопросы теста', worksheet: 'Задания рабочего листа', questions: 'Вопросы для повторения' };
const lesson = [
  'Назовите тему урока и соберите предположения класса.',
  'Обсудите главные понятия и предложите краткое объяснение.',
  'Разберите пример и объясните ход рассуждения.',
  'Предложите ученикам объяснить идею друг другу своими словами.',
  'Завершите урок короткой самостоятельной проверкой.',
  'Обсудите, в какой новой ситуации пригодится этот материал.',
  'Разберите распространённое затруднение и предложите второй пример.',
  'Попросите учеников сформулировать вопрос для следующего урока.',
];
const questions = [
  'Сформулируйте главную мысль темы в одном предложении.',
  'Назовите два важных понятия и кратко объясните их.',
  'Приведите простой пример и объясните его связь с темой.',
  'Объясните тему ученику, который впервые с ней знакомится.',
  'Составьте краткий вывод по изученной теме.',
  'Покажите, как применить основную идею в новой ситуации.',
  'Сравните два примера по теме. Что у них общего?',
  'Сформулируйте собственный вопрос по теме и обоснуйте ответ.',
  'Назовите условие, при котором правило темы перестанет работать.',
  'Сделайте схему, связывающую основные понятия.',
  'Сравните два объяснения и обоснуйте, какое точнее.',
  'Предложите способ проверить, верен ли ваш вывод.',
];

export function mockAdaptation({ source, type, length, subject, withAnswers, withCriteria, instruction, questionCount, difficulty }: AdaptationInput): AdaptationResult {
  const text = source.kind === 'text' ? source.text : source.kind === 'library' ? source.description : '';
  const excerpt = text.replace(/\s+/gu, ' ').match(/[^.!?…]+[.!?…]*/u)?.[0]?.trim().slice(0, 220);
  const topic = source.kind === 'topic' ? source.topic : source.kind === 'library' ? source.title
    : source.kind === 'file' ? source.file.name.replace(/\.[^.]+$/u, '') : excerpt || subject || 'Учебный материал';
  const shortTopic = topic.length > 72 ? topic.slice(0, 69) + '…' : topic;
  const arranged = difficulty === 'advanced' ? [...questions.slice(5), ...questions.slice(0, 5)]
    : difficulty === 'basic' ? [...questions.slice(0, 4), ...questions.slice(-1), ...questions.slice(4, -1)] : questions;
  const items = type === 'lesson' ? lesson.slice(0, sizes[length]) : arranged.slice(0, questionCount ?? sizes[length]);
  if (excerpt && difficulty !== 'advanced') {
    items[0] = type === 'lesson' ? 'Начните урок с обсуждения фрагмента «' + excerpt + '»'
      : 'Прочитайте фрагмент «' + excerpt + '» и объясните его своими словами.';
  } else if (type !== 'lesson') {
    items[0] = 'По теме «' + shortTopic + '». ' + items[0];
  }
  const sections = [{ title: sectionTitles[type], items }];
  if (withAnswers) sections.push({ title: 'Ориентиры для ответов', items: items.map((_, index) =>
    index === 0 && excerpt && difficulty !== 'advanced' ? 'В ответе передана мысль фрагмента «' + excerpt + '».'
      : 'Укажите ожидаемый ответ к пункту ' + (index + 1) + ' по теме «' + shortTopic + '».') });
  if (withCriteria) sections.push({ title: 'Критерии оценивания', items: [
    'Точность содержания — до 2 баллов.', 'Обоснованность примеров и выводов — до 2 баллов.', 'Ясность ответа — 1 балл.',
  ] });
  if (instruction) sections.push({ title: 'Пожелание учителя', items: [instruction] });
  return {
    title: adaptationTypes[type] + ' · ' + shortTopic,
    sections,
    notice: source.kind === 'file' || (source.kind === 'library' && source.file)
      ? 'Демонстрационный шаблон. Содержимое вложения станет доступно после подключения обработки файлов.'
      : 'Демонстрационный черновик по локальному шаблону. Проверьте и заполните ответы перед использованием.',
  };
}
