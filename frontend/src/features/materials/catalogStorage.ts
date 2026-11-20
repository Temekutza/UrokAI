import { saveWorkspace } from '../sections/workspaceStore';
import { initialMaterialCatalog } from './mockCatalog';
import type { MaterialCatalog } from './types';

const databaseName = 'urokai-materials';
const storageError = 'Не удалось открыть библиотеку на этом устройстве. Проверьте настройки браузера и повторите попытку.';
let connection: Promise<IDBDatabase> | undefined;

function openDatabase(): Promise<IDBDatabase> {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('catalog');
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
        const previous = read.result as MaterialCatalog | undefined;
        catalog = previous ?? initialMaterialCatalog;
        if (update) {
          catalog = update(catalog);
          store.put(catalog, 'main');
        }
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
