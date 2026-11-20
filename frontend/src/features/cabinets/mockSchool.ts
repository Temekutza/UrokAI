import { demoParent, demoStudentAccounts, demoTeacher } from '../../app/demoAccounts';
import type {
  Assignment, AssignmentRecipient, AttendanceRecord, AttendanceStatus, Grade, ParentStudentRelation, SchoolClass,
  Student, Subject, Submission, Teacher, TeachingAssignment,
} from './types';

export const schoolClasses: readonly SchoolClass[] = [
  { id: '5a', name: '5А' }, { id: '2a', name: '2 класс' }, { id: '8b', name: '8Б' },
];

export const schoolStudents: readonly Student[] = demoStudentAccounts.map(({ id: userId, studentId: id, name, classId }) => ({
  id, userId, name, classId,
}));

export const parentStudents: readonly ParentStudentRelation[] = schoolStudents.map(({ id }) => ({ parentId: demoParent.id, studentId: id }));

export const schoolTeachers: readonly Teacher[] = [
  demoTeacher,
  { id: 'teacher-ivanova', role: 'teacher', name: 'Елена Иванова' },
  { id: 'teacher-smirnova', role: 'teacher', name: 'Анна Смирнова' },
  { id: 'teacher-petrov', role: 'teacher', name: 'Игорь Петров' },
  { id: 'teacher-sokolova', role: 'teacher', name: 'Мария Соколова' },
  { id: 'teacher-orlova', role: 'teacher', name: 'Наталья Орлова' },
  { id: 'teacher-kozlov', role: 'teacher', name: 'Роман Козлов' },
];

const subjects = {
  math: 'Математика', russian: 'Русский язык', geography: 'География', history: 'История', world: 'Окружающий мир',
  reading: 'Литературное чтение', english: 'Английский язык', biology: 'Биология', physics: 'Физика', art: 'ИЗО',
} as const;
type SubjectKey = keyof typeof subjects;
export const schoolSubjects: readonly Subject[] = Object.entries(subjects).map(([id, name]) => ({ id, name }));

const teachingByClass: Record<string, Partial<Record<SubjectKey, readonly string[]>>> = {
  '2a': { math: [demoTeacher.id], russian: [demoTeacher.id], world: [demoTeacher.id], reading: [demoTeacher.id],
    art: ['teacher-sokolova'] },
  '5a': { math: [demoTeacher.id, 'teacher-ivanova'], russian: ['teacher-smirnova', demoTeacher.id], geography: ['teacher-kozlov'],
    history: ['teacher-petrov'], world: [demoTeacher.id] },
  '8b': { math: ['teacher-ivanova'], russian: ['teacher-smirnova'], geography: ['teacher-kozlov', demoTeacher.id],
    history: ['teacher-petrov'], english: ['teacher-sokolova'], biology: ['teacher-orlova'], physics: ['teacher-petrov'] },
};
export const teachingAssignments: readonly TeachingAssignment[] = Object.entries(teachingByClass).flatMap(([classId, entries]) =>
  Object.entries(entries).flatMap(([subjectId, teacherIds]) => teacherIds.map((teacherId) => ({ classId, subjectId, teacherId }))));

const marksByStudent: Record<string, Partial<Record<SubjectKey, readonly Grade['value'][]>>> = {
  'student-alexey': { math: [5, 4, 5, 4, 5], russian: [4, 4, 5, 4, 4], geography: [5, 5], history: [4], world: [5, 5, 4, 5] },
  'student-maria': { math: [5, 5, 4, 5], russian: [5, 4, 4], world: [5, 5], reading: [5, 4, 5], art: [5, 5, 5] },
  'student-dmitry': { math: [4, 4, 3, 5], russian: [4, 3, 4, 4], geography: [5, 4], history: [4, 5, 5],
    english: [5, 4, 5, 5], biology: [5, 4, 4], physics: [3, 4, 4] },
};
const markNames = ['Ответ на уроке', 'Самостоятельная работа', 'Домашнее задание', 'Работа в классе', 'Проверочная работа'];
export const schoolGrades: readonly Grade[] = schoolStudents.flatMap((student) =>
  Object.entries(marksByStudent[student.id] ?? {}).flatMap(([subjectId, marks]) => {
    const teacherId = teachingAssignments.find((entry) => entry.classId === student.classId && entry.subjectId === subjectId)?.teacherId ?? demoTeacher.id;
    return (['second', 'first'] as const).flatMap((period) => (period === 'second' ? marks : [...marks].slice(0, 3).reverse())
      .map((value, index) => ({
        id: [student.id, subjectId, period, index].join('-'), studentId: student.id, subjectId, teacherId, period,
        date: (period === 'second' ? '2026-11-' : '2026-10-') + String(20 - index * 3).padStart(2, '0'),
        label: markNames[index] ?? 'Работа на уроке', value,
      })));
  }));

const currentExceptions: Record<string, Record<number, AttendanceStatus>> = {
  'student-alexey': { 18: 'sick' }, 'student-maria': { 4: 'sick', 5: 'sick' },
  'student-dmitry': { 13: 'absent', 19: 'sick' },
};
export const schoolAttendance: readonly AttendanceRecord[] = schoolStudents.flatMap(({ id: studentId }, index) =>
  [10, 11].flatMap((month) => Array.from({ length: month === 11 ? 20 : 31 }, (_, i) => i + 1).flatMap((day) => {
    const weekday = new Date(Date.UTC(2026, month - 1, day)).getUTCDay();
    if (weekday === 0 || weekday === 6) return [];
    const status = month === 11 ? currentExceptions[studentId]?.[day] ?? 'present'
      : day === 20 + index ? 'sick' : 'present';
    const date = '2026-' + month + '-' + String(day).padStart(2, '0');
    return [{ studentId, date, status }];
  })));

const exercises: Record<SubjectKey, readonly [string, string][]> = {
  math: [
    ['Сравнение дробей', 'Сравните дроби 3/8 и 5/8. Объясните, как сравнивать дроби с одинаковым знаменателем.'],
    ['Математические задачи', 'Решите две задачи из пройденной темы. Запишите условие, решение и ответ.'],
    ['Подготовка к самостоятельной', 'Выберите три упражнения из последнего параграфа и проверьте решения.'],
  ],
  russian: [
    ['Словарная работа', 'Запишите пять слов из словаря, поставьте ударение и подчеркните орфограммы.'],
    ['Разбор предложений', 'Запишите три предложения. Найдите главные члены и подпишите части речи.'],
  ],
  geography: [
    ['Карта и условные знаки', 'Отметьте на контурной карте два объекта из параграфа и подпишите их.'],
    ['Наблюдение за погодой', 'Запишите температуру, облачность и направление ветра. Сравните с предыдущим днём.'],
  ],
  history: [
    ['Историческая лента времени', 'Выберите три события из пройденной темы и укажите их даты на ленте времени.'],
    ['Работа с источником', 'Прочитайте отрывок из учебника. Кратко опишите автора, событие и вывод.'],
  ],
  world: [
    ['Живая и неживая природа', 'Найдите рядом с домом по три примера живой и неживой природы.'],
    ['Дневник наблюдений', 'Запишите два наблюдения за природой по дороге из школы.'],
  ],
  reading: [['Читаем и пересказываем', 'Прочитайте рассказ, запишите имя главного героя и перескажите начало.'],
    ['Любимый герой', 'Нарисуйте любимого героя и запишите, чем он вам понравился.']],
  english: [['My school day', 'Напишите пять предложений на английском о вашем школьном дне.'],
    ['Vocabulary practice', 'Составьте короткие предложения с пятью новыми словами.']],
  biology: [['Строение клетки', 'Нарисуйте клетку и подпишите основные части.'],
    ['Сравнение тканей', 'Назовите два вида тканей и объясните по одной их функции.']],
  physics: [['Измерение величин', 'Измерьте длину трёх домашних предметов. Запишите результат и единицу измерения.'],
    ['Задача на плотность', 'Запишите формулу плотности и решите задачу из параграфа.']],
  art: [['Осенний пейзаж', 'Нарисуйте осенний пейзаж. Используйте не менее трёх цветов.'],
    ['Орнамент', 'Придумайте узор, в котором повторяются две формы.']],
};

type AssignmentSeed = { assignment: Assignment; recipient: AssignmentRecipient };

const taskRecords: AssignmentSeed[] = teachingAssignments.flatMap(({ classId, subjectId, teacherId }) => {
  const prompts = exercises[subjectId as SubjectKey];
  return (prompts ?? []).map(([title, description], index) => {
    const id = ['school', classId, subjectId, teacherId, index + 1].join('-');
    const assignment: Assignment = {
      id, teacherId, subjectId, title, description,
      dueDate: '2026-11-' + (index === 0 ? '24' : index === 1 ? '27' : '17'),
      criteria: ['Дан ответ на вопрос задания', 'Ответ обоснован'],
    };
    const recipient: AssignmentRecipient = { assignmentId: id, type: 'class', classId };
    return { assignment, recipient };
  });
});

const individualAssignments: AssignmentSeed[] = [
  {
    assignment: { id: 'school-alexey-revision', subjectId: 'math', teacherId: demoTeacher.id, title: 'Порядок действий',
      description: 'Вычислите значение выражения 36 − (8 + 4) × 2. Запишите каждое действие отдельно.', dueDate: '2026-11-23' },
    recipient: { assignmentId: 'school-alexey-revision', type: 'student', studentId: 'student-alexey' },
  },
  {
    assignment: { id: 'school-alexey-regions', subjectId: 'geography', teacherId: 'teacher-kozlov', title: 'Регионы России',
      description: 'Выберите два региона. Сравните их климат и природные условия.', dueDate: '2026-11-21' },
    recipient: { assignmentId: 'school-alexey-regions', type: 'student', studentId: 'student-alexey' },
  },
];

export const schoolAssignments = [...taskRecords, ...individualAssignments].map(({ assignment }) => assignment);
export const schoolRecipients = [...taskRecords, ...individualAssignments].map(({ recipient }) => recipient);

export const initialSubmissions: Submission[] = [
  { id: 'demo-returned', assignmentId: 'school-alexey-revision', studentId: 'student-alexey', teacherId: demoTeacher.id,
    submittedAt: '2026-11-18T11:00:00+03:00', late: false, comment: 'Решение в тетради', attachments: [],
    review: { state: 'revision', comment: 'Сначала раскройте скобки. Покажите отдельно каждое действие.' } },
  { id: 'demo-checking', assignmentId: 'school-alexey-regions', studentId: 'student-alexey', teacherId: 'teacher-kozlov',
    submittedAt: '2026-11-20T08:00:00+03:00', late: false, comment: '', attachments: [], review: { state: 'checking' } },
  { id: 'demo-reviewed', assignmentId: 'school-5a-history-teacher-petrov-1', studentId: 'student-alexey', teacherId: 'teacher-petrov',
    submittedAt: '2026-11-19T16:00:00+03:00', late: false, comment: '', attachments: [],
    review: { state: 'reviewed', grade: 4, comment: 'Лента времени составлена верно. Проверьте дату последнего события.' } },
  { id: 'demo-submitted', assignmentId: 'school-5a-russian-teacher-smirnova-2', studentId: 'student-alexey', teacherId: 'teacher-smirnova',
    submittedAt: '2026-11-20T09:00:00+03:00', late: false, comment: '', attachments: [], review: { state: 'submitted' } },
];

