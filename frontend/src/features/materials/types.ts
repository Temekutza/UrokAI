import type { AdaptationResult } from './adaptation';

export const materialTypes = {
  presentation: 'Презентация', lesson: 'План урока', worksheet: 'Рабочий лист',
  control: 'Контрольная работа', selfwork: 'Самостоятельная работа', test: 'Тест',
  dictation: 'Диктант', questions: 'Вопросы для повторения', cards: 'Карточки', guide: 'Методические рекомендации',
  spreadsheet: 'Таблица', scan: 'Скан', other: 'Другое',
} as const;
export type MaterialType = keyof typeof materialTypes;
export const didacticTypes = { worksheet: 'Рабочие листы', test: 'Тесты', cards: 'Карточки' } as const;
export type DidacticType = keyof typeof didacticTypes;
export const isDidactic = (type: MaterialType): type is DidacticType => Object.hasOwn(didacticTypes, type);
export const materialUses = { classroom: 'На уроке', independent: 'Для самостоятельной работы' } as const;
export type MaterialUse = keyof typeof materialUses;
export type MaterialFormat = 'presentation' | 'document' | 'spreadsheet' | 'test' | 'pdf' | 'image';
export type TextStatus = 'extracted' | 'scanned' | 'deferred' | 'none' | 'empty' | 'failed';

export interface MaterialAsset {
  id: number;
  role: string;
  name: string;
  mediaType: string;
  bytes: number;
  url: string;
  width?: number | null;
  height?: number | null;
  pageCount?: number | null;
}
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
  sourceText?: string;
  textStatus?: TextStatus;
  imported?: boolean;
  assets?: MaterialAsset[];
}

export interface MaterialCatalog {
  folders: MaterialFolder[];
  items: Material[];
}
