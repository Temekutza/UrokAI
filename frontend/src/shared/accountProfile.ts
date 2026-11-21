import { sessionValue } from '../app/demoAccounts';

const photoKey = (id: string) => 'urokai.account.photo.' + id;

export function accountPhoto(id: string) {
  return sessionValue(photoKey(id)) ?? '';
}

export function saveAccountPhoto(id: string, value: string) {
  sessionValue(photoKey(id), value);
}

export async function photoFromFile(file: File) {
  if (!file.type.startsWith('image/')) throw new Error('Выберите изображение.');
  if (file.size > 8 * 1024 * 1024) throw new Error('Фото должно быть не больше 8 МБ.');
  const bitmap = await createImageBitmap(file);
  const max = 320;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Не удалось обработать фото.');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.86);
}
