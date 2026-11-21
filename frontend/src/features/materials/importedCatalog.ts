import { saveWorkspace } from '../sections/workspaceStore';
import { materialTypes, type Material, type MaterialCatalog, type MaterialFormat, type MaterialType, type MaterialUse, type TextStatus } from './types';

const hiddenKey = 'urokai.library.hidden';
let remote: Material[] = [];

const hiddenIds = () => {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(hiddenKey) || '[]') as string[];
    return new Set(parsed);
  } catch {
    return new Set<string>();
  }
};

export const hideImported = (ids: readonly string[]) => {
  const next = hiddenIds();
  ids.forEach((id) => next.add(id));
  sessionStorage.setItem(hiddenKey, JSON.stringify([...next]));
  remote = remote.filter((item) => !next.has(item.id));
};

export const overlayCatalog = (catalog: MaterialCatalog): MaterialCatalog => {
  const gone = hiddenIds();
  const local = catalog.items.filter((item) => !item.imported);
  const ids = new Set(local.map((item) => item.id));
  const extra = remote.filter((item) => !ids.has(item.id) && !gone.has(item.id));
  return { folders: catalog.folders, items: [...extra, ...local] };
};

export const rememberImported = (items: readonly Material[]) => {
  remote = remote.map((item) => items.find((next) => next.id === item.id) ?? item);
};

const formats = new Set<MaterialFormat>(['presentation', 'document', 'spreadsheet', 'test', 'pdf', 'image']);
const uses = new Set<MaterialUse>(['classroom', 'independent']);
const textStatuses = new Set<TextStatus>(['extracted', 'scanned', 'deferred', 'none', 'empty', 'failed']);

const text = (value: unknown) => typeof value === 'string' ? value : '';

const readAsset = (value: unknown) => {
  if (!value || typeof value !== 'object') return null;
  const record = value as { id?: unknown; role?: unknown; name?: unknown; mediaType?: unknown; bytes?: unknown; url?: unknown; width?: unknown; height?: unknown; pageCount?: unknown };
  const id = typeof record.id === 'number' ? record.id : 0;
  const url = text(record.url);
  if (!id || !url) return null;
  return {
    id,
    role: text(record.role),
    name: text(record.name) || 'Файл',
    mediaType: text(record.mediaType) || 'application/octet-stream',
    bytes: typeof record.bytes === 'number' ? record.bytes : 0,
    url: url.startsWith('/api/') ? url : `/api${url.startsWith('/') ? url : `/${url}`}`,
    width: typeof record.width === 'number' ? record.width : null,
    height: typeof record.height === 'number' ? record.height : null,
    pageCount: typeof record.pageCount === 'number' ? record.pageCount : null,
  };
};

const readMaterial = (value: unknown): Material | null => {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const id = text(record.id);
  const title = text(record.title);
  if (!id || !title) return null;
  const type = text(record.type);
  const format = text(record.format);
  const use = text(record.use);
  const textStatus = text(record.textStatus);
  return {
    id,
    title,
    description: text(record.description),
    folderId: null,
    className: text(record.className),
    subject: text(record.subject),
    ...(uses.has(use as MaterialUse) ? { use: use as MaterialUse } : {}),
    type: type in materialTypes ? type as MaterialType : 'other',
    format: formats.has(format as MaterialFormat) ? format as MaterialFormat : 'document',
    modifiedAt: typeof record.modifiedAt === 'number' ? record.modifiedAt : 0,
    bytes: typeof record.bytes === 'number' ? record.bytes : 0,
    details: text(record.details),
    sourceText: text(record.sourceText),
    ...(textStatuses.has(textStatus as TextStatus) ? { textStatus: textStatus as TextStatus } : {}),
    imported: true,
    assets: Array.isArray(record.assets) ? record.assets.flatMap((asset) => {
      const parsed = readAsset(asset);
      return parsed ? [parsed] : [];
    }) : [],
  };
};

export async function loadImportedMaterials(): Promise<void> {
  try {
    const response = await fetch('/api/library');
    const body = response.ok ? await response.json() as { items?: unknown } : null;
    remote = Array.isArray(body?.items) ? body.items.flatMap((item) => {
      const material = readMaterial(item);
      return material ? [material] : [];
    }) : [];
  } catch {
    remote = [];
  }
  saveWorkspace((workspace) => ({ ...workspace, materialCatalog: overlayCatalog(workspace.materialCatalog) }));
}
