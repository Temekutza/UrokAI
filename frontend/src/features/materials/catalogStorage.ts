import { saveWorkspace } from '../sections/workspaceStore';
import { hideImported, overlayCatalog, rememberImported } from './importedCatalog';
import { initialMaterialCatalog } from './mockCatalog';
import type { MaterialCatalog } from './types';

const databaseName = 'urokai-materials';
const storageError = 'Не удалось открыть библиотеку на этом устройстве. Проверьте настройки браузера и повторите попытку.';
let connection: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 3);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('catalog')) database.createObjectStore('catalog');
      else request.transaction?.objectStore('catalog').clear();
    };
    request.onerror = () => reject(new Error(storageError));
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => { database.close(); connection = undefined; };
      resolve(database);
    };
  }).catch((error: unknown) => { connection = undefined; throw error; });
  return connection;
}

export async function commitMaterialCatalog(update?: (catalog: MaterialCatalog) => MaterialCatalog): Promise<MaterialCatalog> {
  const database = await openDatabase();
  const next = await new Promise<MaterialCatalog>((resolve, reject) => {
    const transaction = database.transaction('catalog', update ? 'readwrite' : 'readonly');
    const store = transaction.objectStore('catalog');
    const read = store.get('main');
    let catalog = initialMaterialCatalog;
    let failure: unknown;
    read.onsuccess = () => {
      try {
        const saved = read.result as MaterialCatalog | undefined;
        const base = {
          folders: [],
          items: saved?.items ?? [],
        };
        const visible = overlayCatalog(base);
        catalog = update ? update(visible) : visible;
        const removed = visible.items.filter((item) => item.imported && !catalog.items.some((next) => next.id === item.id));
        if (update && removed.length) {
          hideImported(removed.map((item) => item.id));
          removed.forEach((item) => { void fetch(`/api/library/${encodeURIComponent(item.id)}`, { method: 'DELETE' }); });
        }
        const edited = update ? catalog.items.filter((item) => {
          if (!item.imported) return false;
          const before = visible.items.find((entry) => entry.id === item.id);
          return !!before && (before.title !== item.title || before.className !== item.className || before.subject !== item.subject);
        }) : [];
        if (edited.length) {
          rememberImported(edited);
          edited.forEach((item) => {
            void fetch(`/api/library/${encodeURIComponent(item.id)}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ title: item.title, className: item.className, subject: item.subject ?? '' }),
            });
          });
        }
        const stored = { folders: catalog.folders, items: catalog.items.filter((item) => !item.imported) };
        if (update) store.put(stored, 'main');
        catalog = overlayCatalog(stored);
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
    transaction.oncomplete = () => resolve(catalog);
    transaction.onabort = () => reject(failure ?? new Error(transaction.error?.name === 'QuotaExceededError'
      ? 'Недостаточно места в браузере. Освободите место и повторите попытку.' : 'Не удалось сохранить библиотеку. Повторите попытку.'));
  });
  saveWorkspace((workspace) => ({ ...workspace, materialCatalog: next }));
  return next;
}
