import { createId } from '../../shared/createId';
import { textMatches } from '../../shared/fuzzySearch';
import { adaptationFileError, type AdaptationResult } from './adaptation';
import { commitMaterialCatalog } from './catalogStorage';
import { materialTypes, materialUses, type Material, type MaterialCatalog, type MaterialSort, type MaterialType } from './types';

const sorters: Record<MaterialSort, (left: Material, right: Material) => number> = {
  recent: (left, right) => right.modifiedAt - left.modifiedAt,
  oldest: (left, right) => left.modifiedAt - right.modifiedAt,
  name: (left, right) => left.title.localeCompare(right.title, 'ru'),
};

export interface MaterialFilters {
  type: MaterialType | '';
  className: string;
  subject: string;
  folder: string;
}

export const emptyMaterialFilters: MaterialFilters = { type: '', className: '', subject: '', folder: '' };

export function findMaterials(catalog: MaterialCatalog, filters: MaterialFilters, query: string, sort: MaterialSort) {
  return catalog.items.filter((item) => (!filters.type || item.type === filters.type)
    && (!filters.className || item.className === filters.className || filters.className === '-' && !item.className)
    && (!filters.subject || item.subject === filters.subject)
    && (!filters.folder || (item.folderId ?? '-') === filters.folder)
    && textMatches(query, [item.title, item.subject, item.className, item.description].filter(Boolean).join(' '))).sort(sorters[sort]);
}

const months = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

export const formatMaterialMeta = (item: Material, folderName?: string) => {
  const modified = new Date(item.modifiedAt);
  const date = `${modified.getUTCDate()} ${months[modified.getUTCMonth()]}`;
  return [materialTypes[item.type], item.subject, item.className, item.use && materialUses[item.use], folderName !== item.subject && folderName, `Изменено ${date}`].filter(Boolean).join(' · ');
};

export const createMaterialFromFile = (file: File, modifiedAt: number, folderId: string | null): Material => {
  const presentation = /\.(?:pptx?|odp)$/i.test(file.name);
  const spreadsheet = /\.(?:xlsx?|ods|csv)$/i.test(file.name);
  const pdf = /\.pdf$/i.test(file.name);
  return {
    id: createId(), title: file.name, description: '', folderId, className: '',
    type: presentation ? 'presentation' : spreadsheet ? 'spreadsheet' : 'other',
    format: presentation ? 'presentation' : spreadsheet ? 'spreadsheet' : pdf ? 'pdf' : 'document',
    modifiedAt, bytes: file.size, file,
  };
};

export const canAdaptMaterial = (item: Material) => {
  if (item.imported) return item.textStatus === 'extracted' && !!item.sourceText?.trim();
  return item.file
    ? item.file.type === 'text/plain' || /\.txt$/iu.test(item.file.name) || !adaptationFileError(item.file)
    : !!(item.content || item.description.trim() || import.meta.env.VITE_MATERIAL_ADAPTATION_MODE === 'api');
};

export const librarySourceText = (item: Material) => (item.sourceText || item.description).slice(0, 8000);

export function withMaterialContent(item: Material, content: AdaptationResult): Material {
  const text = [content.title, ...content.sections.map((section) => `${section.title}\n${section.items.map((line, index) => `${index + 1}. ${line}`).join('\n')}`)].join('\n\n');
  const file = new File([text], `${content.title.replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '_')}.txt`, { type: 'text/plain' });
  return { ...item, title: content.title, content, description: content.sections[0]?.items[0] ?? '', modifiedAt: Date.now(), bytes: file.size, file };
}

export const putLessonMaterial = (catalog: MaterialCatalog,
  lesson: Pick<Material, 'id' | 'title' | 'description' | 'className' | 'subject'>, modifiedAt: number): MaterialCatalog => {
  const id = lesson.id === 'climate' ? 'material-climate' : lesson.id;
  const previous = catalog.items.find((item) => item.id === id);
  const item: Material = {
    ...lesson,
    id,
    title: lesson.id === 'climate' ? `План урока «${lesson.title}»` : lesson.title,
    folderId: previous?.folderId ?? null,
    type: 'lesson',
    format: previous?.format ?? 'document',
    modifiedAt,
    bytes: previous?.bytes ?? 0,
  };
  return { ...catalog, items: [item, ...catalog.items.filter((entry) => entry.id !== id)] };
};

export async function storeGeneratedMaterial(item: Material) {
  await commitMaterialCatalog((catalog) => ({
    ...catalog,
    items: [item, ...catalog.items.filter((entry) => entry.id !== item.id)],
  }));
}
