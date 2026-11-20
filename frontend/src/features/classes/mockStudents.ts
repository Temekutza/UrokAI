import { demoDate } from '../../shared/demoDate';
import { mockReviews } from '../review/mockReviews';
import type { ClassAssignment, ClassStudent } from './types';

export const defaultClassId = 'grade-3';
export const classDemoDay = demoDate;

const roster = [
  ['Алиса', 'Новикова', 92, 1, 18, '20T10:24', 0],
  ['Максим', 'Петров', 88, 0, 17, '20T09:47', 1],
  ['София', 'Иванова', 85, 1, 16, '19T16:32', 2],
  ['Артём', 'Смирнов', 83, 0, 15, '19T15:18', 3],
  ['Полина', 'Кузнецова', 78, 1, 14, '19T14:55', 4],
  ['Егор', 'Соколов', 76, 0, 13, '19T14:20', 5],
  ['Мария', 'Орлова', 74, 0, 13, '19T13:58', 6],
  ['Иван', 'Волков', 72, 0, 12, '19T13:20', 7],
  ['Кира', 'Лебедева', 69, 0, 12, '19T12:10', 8],
  ['Ева', 'Морозова', 90, 0, 16, '18T17:09'],
  ['Даниил', 'Васильев', 68, 0, 11, '18T17:00'],
  ['Анна', 'Фёдорова', 89, 0, 17, '18T16:51'],
  ['Михаил', 'Павлов', 83, 0, 14, '18T16:30'],
  ['Алексей', 'Белый', 62, 0, 10, '18T15:20'],
  ['Варвара', 'Попова', 91, 0, 16, '18T13:27'],
  ['Роман', 'Зайцев', 61, 0, 10, '17T10:11'],
  ['Лев', 'Козлов', 70, 0, 12, '17T09:30'],
  ['Милана', 'Борисова', 80, 0, 14, '16T14:12'],
  ['Павел', 'Андреев', 77, 0, 13, '15T11:10'],
  ['Вероника', 'Климова', 81, 0, 15, '15T10:30'],
  ['Тимофей', 'Поляков', 65, 0, 11, '13T12:30'],
  ['Дарья', 'Макарова', 64, 0, 10, '11T15:18'],
  ['Виктория', 'Романова', 58, 0, 9, '10T11:40'],
  ['Андрей', 'Виноградов', 0, 0, 0, null],
] as const;

const grade3: ClassStudent[] = roster.map(([firstName, lastName, progress, pending, completed, activity, photoIndex], index) => ({
  id: `grade-3-${index + 1}`, classId: defaultClassId, firstName, lastName, progress, pending, completed,
  present: 23 + index % 3, lessons: 25, lastActivity: activity ? `2026-11-${activity}:00+03:00` : null,
  joinedAt: Date.UTC(2025, 8, 1), archived: false, ...(photoIndex !== undefined ? { photoIndex } : {}),
}));

const grade5: ClassStudent[] = mockReviews.map((work, index) => {
  const [firstName = work.student, ...last] = work.student.split(' ');
  return { id: `grade-5-${index + 1}`, classId: '5a', firstName, lastName: last.join(' '),
    progress: Math.max(0, 86 - index * 4), pending: 0, completed: 12 - index, present: 22, lessons: 24,
    lastActivity: `2026-11-19T${String(17 - index).padStart(2, '0')}:20:00+03:00`,
    joinedAt: Date.UTC(2025, 8, 1), archived: false, reviewId: work.id };
});

const grade8Names = [
  'Елизавета Богданова', 'Степан Денисов', 'Марк Сидоров', 'Юлия Захарова', 'Никита Мельников', 'Лилия Фролова',
  'Илья Гусев', 'Ксения Комарова', 'Вадим Наумов', 'Арина Захарченко', 'Константин Маслов', 'Екатерина Белова',
  'Ярослав Ефимов', 'Ульяна Егорова', 'Владислав Громов', 'Наталья Калинина', 'Глеб Жуков', 'Регина Карпова',
  'Руслан Осипов', 'Таисия Семёнова', 'Валерия Сорокина', 'Антон Колесников', 'Майя Никитина', 'Всеволод Крылов',
];
const grade8: ClassStudent[] = grade8Names.map((name, index) => {
  const [firstName = '', lastName = ''] = name.split(' ');
  return { id: `grade-8-${index + 1}`, classId: '8a', firstName, lastName, progress: 96 - index * 2,
    pending: 0, completed: 19 - Math.floor(index / 2), present: 23 + index % 3, lessons: 25,
    lastActivity: `2026-11-${19 - Math.floor(index / 7)}T${String(17 - index % 7).padStart(2, '0')}:40:00+03:00`,
    joinedAt: Date.UTC(2025, 8, 1), archived: false };
});

export const initialStudents: ClassStudent[] = [...grade3, ...grade5, ...grade8];

export const initialClassAssignments: readonly ClassAssignment[] = [
  { id: 'shares', classId: defaultClassId, title: 'Доли', subject: 'Математика', dueDate: '2026-11-22', isNew: true,
    description: 'Разделите фигуры на равные части. Отметьте половину, треть и четверть, затем запишите доли.' },
  { id: 'russian-climate', classId: defaultClassId, title: 'Климат России', subject: 'Окружающий мир', dueDate: '2026-11-24', isNew: true,
    description: 'Сравните погоду двух городов и объясните, какие условия влияют на их климат.' },
  { id: 'vowels', classId: defaultClassId, title: 'Правописание безударных гласных', subject: 'Русский язык', dueDate: '2026-11-25', isNew: false,
    description: 'Подберите проверочные слова, подчеркните безударные гласные и объясните написание.' },
];
