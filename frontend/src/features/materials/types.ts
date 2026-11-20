import type { AdaptationResult } from './adaptation';

export const materialTypes = { lesson: 'План урока', presentation: 'Презентация', worksheet: 'Рабочий лист', test: 'Тест', questions: 'Вопросы для повторения', cards: 'Карточки', guide: 'Методические рекомендации', spreadsheet: 'Таблица', other: 'Другое' } as const;
export type MaterialType = keyof typeof materialTypes;
export const didacticTypes = { worksheet: 'Рабочие листы', test: 'Тесты', cards: 'Карточки' } as const;
export type DidacticType = keyof typeof didacticTypes;
export const isDidactic = (type: MaterialType): type is DidacticType => Object.hasOwn(didacticTypes, type);
export const materialUses = { classroom: 'На уроке', independent: 'Для самостоятельной работы' } as const;
export type MaterialUse = keyof typeof materialUses;
export type MaterialFormat = 'presentation' | 'document' | 'spreadsheet' | 'test' | 'pdf';
export type MaterialSort = 'recent' | 'oldest' | 'name';

export interface MaterialFolder {
  id: string;
  name: string;
}

export interface Material {
  id: string;
  title: string;
  description: string;
  folderId: string | null;
  className: string;
  subject?: string;
  use?: MaterialUse;
  type: MaterialType;
  format: MaterialFormat;
  modifiedAt: number;
  bytes: number;
  file?: File;
  content?: AdaptationResult;
  sourceId?: string;
  details?: string;
}

export interface MaterialCatalog {
  folders: MaterialFolder[];
  items: Material[];
}
