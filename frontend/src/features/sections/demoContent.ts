import { demoTeacher } from '../../app/demoAccounts';
import type { DashboardAction, Page } from '../../app/navigation';
import { initialMaterialCatalog } from '../materials/mockCatalog';
import { initialAssignments } from '../tasks/mockTasks';
import { classByGrade, schoolClassList, subjects } from './school';
import { initialStudents } from '../classes/mockStudents';
import { initialSubmissions } from '../cabinets/mockSchool';
import type { Workspace } from './types';

const [teacherFirstName = demoTeacher.name] = demoTeacher.name.split(' ');

export const initialWorkspace: Workspace = {
  plans: [],
  classes: schoolClassList
    .filter(({ id }) => initialStudents.some((student) => student.classId === id))
    .map(({ id, name }) => ({ id, name, note: '' })),
  students: initialStudents,
  materialCatalog: initialMaterialCatalog,
  assignments: initialAssignments,
  preferences: { name: teacherFirstName, assistantHistory: true, subjects: subjects.map(({ name }) => name) },
  assistantPrompt: '',
  reviews: [],
  journalGrades: [],
  submissions: [...initialSubmissions],
  reviewMetrics: [],
  documents: [],
};

export const materialActions = ['material-seasons', 'material-fractions', 'material-climate'] as const;
export type MaterialAction = (typeof materialActions)[number];

export const materials = {
  'material-seasons': {
    title: 'Презентация «Времена года»',
    meta: `География · ${classByGrade(4).name} · 12 ноя`,
    description: 'Почему меняются времена года? Обсудите наклон земной оси, движение Земли вокруг Солнца и сезонные изменения длины дня.',
  },
  'material-fractions': {
    title: 'Рабочий лист «Дроби»',
    meta: `Математика · ${classByGrade(5).name} · 11 ноя`,
    description: 'Сравните дроби 3/8 и 5/8. Затем найдите общий знаменатель для 2/3 и 3/4, покажите решение и объясните каждый шаг.',
  },
  'material-climate': {
    title: 'План урока «Климат России»',
    meta: `География · ${classByGrade(7).name} · Черновик`,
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
  { title: 'Проверка работ', detail: 'Очередь загруженных работ', page: 'review' },
  { title: 'Уроки и материалы', detail: 'Рабочие листы, презентации и планы уроков', page: 'materials' },
  { title: 'Задания', detail: 'Контрольные и домашние задания', page: 'tasks' },
  { title: 'Ученики', detail: 'Ученики класса', page: 'classes' },
];
