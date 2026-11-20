import type { TaskAssignment, TaskTemplate } from './types';

import { defaultClassId, initialClassAssignments } from '../classes/mockStudents';

export const initialAssignments: TaskAssignment[] = [
  { id: 'syntax', title: 'Контрольная по синтаксису', className: '8А', subject: 'Русский язык', type: 'assessment', dueDate: '2026-11-22', status: 'published',
    description: 'Подчеркните грамматические основы. Укажите тип каждого предложения и объясните постановку знаков препинания.' },
  { id: 'speech', title: 'Карточки «Части речи»', className: '5А', subject: 'Русский язык', type: 'cards', dueDate: '2026-11-24', status: 'inProgress',
    description: 'Распределите слова по частям речи. Для каждой группы составьте пример предложения.' },
  { id: 'weather', title: 'Тест «Климат и погода»', className: '7Б', subject: 'География', type: 'test', dueDate: '2026-11-26', status: 'inProgress',
    description: 'Объясните различие между погодой и климатом. Назовите факторы, которые определяют климат местности.' },
  { id: 'homework-4', title: 'Домашнее задание №4', className: '6А', subject: 'Математика', type: 'homework', dueDate: '2026-11-29', status: 'draft',
    description: 'Выполните упражнения и запишите решение в тетради.' },
  ...initialClassAssignments.filter(({ classId }) => classId === defaultClassId)
    .map(({ id, title, subject, dueDate, description, isNew }): TaskAssignment => ({
      id, title, subject, dueDate, description, className: '3 класс', type: 'homework', status: isNew ? 'published' : 'inProgress',
    })),
];

export const comparisonQuestions = [
  'Сравните дроби и поставьте знак «<», «>» или «=»:\nа) 3/5 и 4/5;      б) 7/8 и 3/8.',
  'Расположите дроби в порядке возрастания:\n2/9, 5/9, 1/9, 7/9.',
  'Найдите и сравните дроби с одинаковыми знаменателями:     4/11 и 9/11;     6/15 и 5/15.',
];

export const comparisonCriteria = ['Правильно сравнивает дроби', 'Объясняет ход решения'];

export const taskTemplates: readonly TaskTemplate[] = [
  { id: 'homework', title: 'Домашнее задание',
    description: '1. Вспомните правило и запишите его своими словами.\n2. Приведите пример.\n3. Выполните задание по образцу.' },
  { id: 'assessment', title: 'Контрольная работа',
    description: '1. Ответьте на теоретический вопрос.\n2. Выполните задание по образцу.\n3. Решите практическую задачу и объясните ход решения.' },
  { id: 'test', title: 'Тест',
    description: '1. Выберите правильный вариант ответа.\n2. Установите соответствия.\n3. Обоснуйте ответ на открытый вопрос.' },
  { id: 'cards', title: 'Карточки',
    description: 'Карточка 1. Вспомните основное определение.\nКарточка 2. Приведите пример.\nКарточка 3. Выполните короткое практическое задание.' },
];
