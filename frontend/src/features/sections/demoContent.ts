import type { DashboardAction, Page } from '../../app/navigation';
import { initialMaterialCatalog } from '../materials/mockCatalog';
import { initialAssignments } from '../tasks/mockTasks';
import { grades } from './school';
import { mockReviews } from '../review/mockReviews';
import { defaultClassId, initialStudents } from '../classes/mockStudents';
import { initialSubmissions, schoolStudents } from '../cabinets/mockSchool';
import type { Workspace } from './types';

export const initialWorkspace: Workspace = {
  plans: [
    { id: 'climate', kind: 'lesson', title: 'Климат России', description: 'Климатические пояса и факторы, которые определяют климат России.', className: '7Б', subject: 'География', done: false },
    { id: 'reminder', kind: 'reminder', title: 'Обновить план на неделю', description: 'Личное напоминание', className: '', done: false },
  ],
  classes: [
    { id: '5a', name: '5А', note: 'Проверка работ по теме «Дроби»' },
    { id: '6a', name: '6А', note: '' },
    { id: '7b', name: '7Б', note: 'Черновик урока «Климат России»' },
    { id: '8a', name: '8А', note: '24 ученика' },
    { id: '8b', name: '8Б', note: '' },
    { id: defaultClassId, name: '3 класс', note: 'Ученики и задания класса' },
    ...grades.filter((grade) => ![3, 5, 6, 7, 8].includes(grade)).map((grade) => ({ id: `${grade}a`, name: `${grade}А`, note: '' })),
  ],
  students: [...initialStudents, ...schoolStudents.map(({ id, classId, name }) => {
    const [lastName = '', firstName = ''] = name.split(' ');
    return { id, classId, firstName, lastName, progress: 0, pending: 0, completed: 0, present: 0, lessons: 0,
      lastActivity: null, joinedAt: Date.UTC(2025, 8, 1), archived: false };
  })],
  materialCatalog: initialMaterialCatalog,
  assignments: initialAssignments,
  preferences: { name: 'Марина', notifications: true, assistantHistory: true, subjects: ['Русский язык', 'Математика', 'Окружающий мир', 'География'] },
  assistantPrompt: '',
  reviews: mockReviews,
  submissions: initialSubmissions,
  reviewMetrics: [],
  documents: [],
};

export const materialActions = ['material-seasons', 'material-fractions', 'material-climate'] as const;
export type MaterialAction = (typeof materialActions)[number];

export const materials = {
  'material-seasons': {
    title: 'Презентация «Времена года»',
    meta: 'География · 4А · 12 ноя',
    description: 'Почему меняются времена года? Обсудите наклон земной оси, движение Земли вокруг Солнца и сезонные изменения длины дня.',
  },
  'material-fractions': {
    title: 'Рабочий лист «Дроби»',
    meta: 'Математика · 5А · 11 ноя',
    description: 'Сравните дроби 3/8 и 5/8. Затем найдите общий знаменатель для 2/3 и 3/4, покажите решение и объясните каждый шаг.',
  },
  'material-climate': {
    title: 'План урока «Климат России»',
    meta: 'География · 7Б · Черновик',
    description: 'Найдите на карте климатические пояса России, сравните климат двух городов на одной широте и объясните различия.',
  },
} satisfies Record<MaterialAction, { title: string; meta: string; description: string }>;

export const draftActions = ['lesson', 'resume-lesson', 'reminder', 'add-reminder'] as const;
export type DraftAction = (typeof draftActions)[number];

export const drafts = {
  'lesson': { title: 'Подготовить урок', kind: 'lesson' },
  'resume-lesson': { title: 'Продолжить урок', kind: 'lesson', id: 'climate' },
  'reminder': { title: 'Обновить план на неделю', kind: 'reminder', id: 'reminder' },
  'add-reminder': { title: 'Новое напоминание', kind: 'reminder' },
} as const;


interface SearchEntry {
  title: string;
  detail: string;
  page: Page;
  action?: DashboardAction;
}

export const searchEntries: SearchEntry[] = [
  { title: 'Проверка работ', detail: 'Очередь работ по теме «Дроби»', page: 'review' },
  { title: 'Уроки и материалы', detail: 'Рабочие листы, презентации и планы уроков', page: 'materials' },
  { title: 'Задания', detail: 'Контрольные и домашние задания', page: 'tasks' },
  { title: 'Классы', detail: 'Списки учеников с 1 по 9 класс', page: 'classes' },
  { title: 'Документооборот', detail: 'Планы, отчёты и заявления', page: 'documents' },
  { title: 'ИИ-помощник', detail: 'План урока, вопросы и адаптация', page: 'assistant' },
  ...materialActions.map((action): SearchEntry => ({
    title: materials[action].title, detail: materials[action].meta, page: 'materials', action,
  })),
];
