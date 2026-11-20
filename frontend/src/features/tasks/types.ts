export const taskStatuses = {
  published: 'Опубликовано',
  inProgress: 'В работе',
  draft: 'Черновик',
  completed: 'Завершено',
} as const;

export type TaskStatus = keyof typeof taskStatuses;

export const taskTypes = { homework: 'Домашнее задание', test: 'Тест', assessment: 'Контрольная работа', cards: 'Карточки' } as const;
export const taskLevels = { basic: 'Базовый', advanced: 'Повышенный', challenge: 'Высокий' } as const;
export type TaskType = keyof typeof taskTypes;
export type TaskLevel = keyof typeof taskLevels;
export const taskTypeOptions = (Object.keys(taskTypes) as TaskType[]).map((value) => ({ value, label: taskTypes[value] }));
export const taskLevelOptions = (Object.keys(taskLevels) as TaskLevel[]).map((value) => ({ value, label: taskLevels[value] }));
export const defaultCriteria = ['Ответ соответствует условию задания', 'Ход решения или объяснение обоснованы', 'Сформулирован итоговый ответ'];

export interface TaskRequest {
  topic: string;
  className: string;
  subject: string;
  type: TaskType;
  level: TaskLevel;
}

export interface TaskReference {
  id: string;
  title: string;
  format: string;
  details?: string;
  file?: File;
}

export interface TaskDraft {
  topic?: string;
  items?: string[];
  instructions?: string;
  references?: TaskReference[];
  title: string;
  className: string;
  dueDate: string;
  subject?: string;
  type?: TaskType;
  level?: TaskLevel;
  criteria?: string[];
  description: string;
  status: TaskStatus;
}

export interface TaskAssignment extends TaskDraft {
  id: string;
  teacherId?: string;
  classId?: string;
}

export interface TaskTemplate {
  id: TaskType;
  title: string;
  description: string;
}
