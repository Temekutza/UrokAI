import type { Material, MaterialCatalog, MaterialFolder } from './types';

const folders: MaterialFolder[] = [
  { id: 'geography', name: 'География' },
  { id: 'mathematics', name: 'Математика' },
  { id: 'homeroom', name: 'Классные часы' },
  { id: 'activities', name: 'Внеурочная деятельность' },
];

const november = (day: number, hour = 12, minute = 0) => Date.UTC(2026, 10, day, hour, minute);
const sampleBytes = 200_000_000;

const recent: Material[] = [
  { id: 'material-seasons', title: 'Презентация «Времена года»', details: 'Презентация · 24 слайда', description: 'Наклон земной оси, движение Земли вокруг Солнца и сезонные изменения длины дня.', folderId: 'geography', className: '4А', subject: 'Окружающий мир', type: 'presentation', format: 'presentation', modifiedAt: november(12, 11, 32), bytes: sampleBytes },
  { id: 'material-fractions', title: 'Рабочий лист «Дроби»', details: 'Рабочий лист · 2 страницы', description: 'Сравнение дробей и упражнения на приведение к общему знаменателю.', folderId: 'mathematics', className: '5А', subject: 'Математика', use: 'classroom', type: 'worksheet', format: 'document', modifiedAt: november(11, 13, 20), bytes: sampleBytes },
  { id: 'material-climate', title: 'План урока «Климат России»', details: 'Документ · 8 страниц', description: 'Климатические пояса, работа с картой и сравнение климата двух городов.', folderId: 'geography', className: '7Б', subject: 'География', type: 'lesson', format: 'spreadsheet', modifiedAt: november(10, 8, 45), bytes: sampleBytes },
  { id: 'climate-test', title: 'Тест «Климат и погода»', details: 'Тест · 15 вопросов', description: 'Вопросы об атмосферных явлениях, климате и погодных наблюдениях.', folderId: 'geography', className: '7Б', subject: 'География', use: 'independent', type: 'test', format: 'test', modifiedAt: november(9, 16, 12), bytes: sampleBytes },
  { id: 'methods', title: 'Методические рекомендации', details: 'Документ · 12 страниц', description: 'Рекомендации по организации внеурочных занятий и групповых проектов.', folderId: 'activities', className: '', subject: 'Внеурочная деятельность', type: 'guide', format: 'pdf', modifiedAt: november(8, 10, 27), bytes: sampleBytes },
  { id: 'geography-1', title: 'Карты и масштаб', details: 'Рабочий лист · 3 страницы', description: 'Задания на чтение карт и вычисление расстояний по масштабу.', folderId: 'geography', className: '7Б', subject: 'География', use: 'classroom', type: 'worksheet', format: 'document', modifiedAt: november(7, 7, 3), bytes: sampleBytes },
  { id: 'ancient-rus', title: 'Презентация «Древняя Русь»', details: 'Презентация · 18 слайдов', description: 'Первые князья, становление государства и торговые пути.', folderId: null, className: '6А', subject: 'История', type: 'presentation', format: 'presentation', modifiedAt: november(6, 12, 48), bytes: sampleBytes },
  { id: 'gradebook-template', title: 'Таблица успеваемости', details: 'Excel · 1 файл', description: 'Пустой шаблон журнала с колонками для заданий и итоговых оценок.', folderId: 'homeroom', className: '', subject: 'Классный журнал', type: 'spreadsheet', format: 'spreadsheet', modifiedAt: november(5, 6, 21), bytes: sampleBytes },
];

const archive = [
  ['geography', ['Карты и масштаб', 'Воды суши', 'Природные зоны', 'Материки и океаны', 'Рельеф Земли', 'Часовые пояса', 'Атмосферное давление', 'Реки России', 'Географические координаты', 'Вулканы', 'Природные ресурсы', 'Мировой океан']],
  ['mathematics', ['Десятичные дроби', 'Умножение и деление', 'Задачи на проценты', 'Площади фигур', 'Координатная прямая', 'Пропорции', 'Сложение дробей', 'Числовые закономерности', 'Уравнения']],
  ['homeroom', ['Правила общения', 'Безопасность в интернете', 'День народного единства', 'Как работать в команде', 'Школьные традиции', 'План классного часа', 'Навыки самоорганизации']],
  ['activities', ['Географическая викторина', 'Научный клуб', 'Проект «Мой город»', 'Экскурсия в музей', 'Календарь мероприятий', 'Школьная выставка', 'Краеведческий маршрут']],
] as const;

const archivedItems = archive.flatMap(([folderId, titles]) => titles.map((title, index): Material => ({
  id: `${folderId}-${index + 1}`,
  title,
  description: `Демонстрационный материал по теме «${title}».`,
  folderId,
  className: folderId === 'mathematics' ? '5А' : folderId === 'geography' ? '7Б' : '',
  subject: folderId === 'mathematics' ? 'Математика' : folderId === 'geography' ? 'География' : '',
  type: index % 2 === 0 ? 'lesson' : index % 3 === 0 ? 'cards' : 'worksheet',
  ...(index % 2 ? { use: index % 3 === 1 ? 'independent' : 'classroom' } as const : {}),
  format: 'document',
  modifiedAt: november(4 - index),
  bytes: index === 0 ? 350_000_000 : sampleBytes,
})));

export const initialMaterialCatalog: MaterialCatalog = { folders, items: [...recent, ...archivedItems.filter(({ id }) => id !== 'geography-1')] };
