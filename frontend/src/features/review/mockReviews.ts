import { demoDate } from '../../shared/demoDate';
import { checkCriteria } from './rubric';
import type { Annotation, ReviewWork } from './types';

const students = [
  'Алиса Новикова',
  'Артём Соколов',
  'Варвара Попова',
  'Данил Козлов',
  'Ева Смирнова',
  'Иван Кузнецов',
  'Кира Морозова',
  'Лев Волков',
  'Мария Орлова',
  'Михаил Лебедев',
  'Полина Фёдорова',
  'София Павлова',
];

const annotations: Annotation[] = [
  { id: 'a1', criterionId: 'criterion-1', x: 0.573, y: 0.226, width: 0.202, height: 0.085, label: 'Первый пример', status: 'pending' },
  { id: 'a2', criterionId: 'criterion-2', x: 0.131, y: 0.481, width: 0.545, height: 0.084, label: 'Второй пример', status: 'pending' },
  { id: 'a3', criterionId: 'criterion-3', x: 0.571, y: 0.708, width: 0.203, height: 0.085, label: 'Третий пример', status: 'pending' },
];

const works: ReviewWork[] = students.map((student, index) => ({
  id: `work-${index + 1}`,
  student,
  receivedAt: `${demoDate}T10:${13 + index}:00+03:00`,
  className: '5А',
  subject: 'Математика',
  criteria: checkCriteria(['Дроби приведены к общему знаменателю', 'Преобразования записаны по шагам', 'Итоговая дробь сокращена'], ''),
  title: 'Дроби',
  grade: null,
  status: 'pending',
  draftSaved: false,
  scanUrl: `${import.meta.env.BASE_URL}scans/work-${index + 1}.jpg`,
  comment: '',
  annotations,
}));

export const demoActiveReviewId = 'work-1';
export const mockReviews = [...works.slice(-2), ...works.slice(0, -2)];
