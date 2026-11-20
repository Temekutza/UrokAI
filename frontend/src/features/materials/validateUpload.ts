import { adaptationFileLimit } from './adaptation';

const extensions = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'odt', 'odp', 'xls', 'xlsx', 'ods', 'csv', 'txt', 'jpg', 'jpeg', 'png', 'webp'];
export const uploadAccept = extensions.map((value) => '.' + value).join(',');

async function officeArchiveHas(file: File, entry: string) {
  const tail = new DataView(await file.slice(Math.max(0, file.size - 65_557)).arrayBuffer());
  for (let offset = tail.byteLength - 22; offset >= 0; offset--) {
    if (tail.getUint32(offset, true) !== 0x06054b50 || offset + 22 + tail.getUint16(offset + 20, true) !== tail.byteLength) continue;
    const size = tail.getUint32(offset + 12, true);
    const start = tail.getUint32(offset + 16, true);
    if (!size || start + size > file.size) return false;
    const directory = new DataView(await file.slice(start, start + size).arrayBuffer());
    const decoder = new TextDecoder();
    for (let index = 0; index + 46 <= size;) {
      if (directory.getUint32(index, true) !== 0x02014b50) return false;
      const nameSize = directory.getUint16(index + 28, true);
      const next = index + 46 + nameSize + directory.getUint16(index + 30, true) + directory.getUint16(index + 32, true);
      if (next > size) return false;
      const name = decoder.decode(new Uint8Array(directory.buffer, index + 46, nameSize));
      if (name === entry) return true;
      index = next;
    }
    return false;
  }
  return false;
}

export async function validateUpload(file: File) {
  const extension = /\.([a-z0-9]+)$/iu.exec(file.name)?.[1]?.toLowerCase();
  if (!extension || !extensions.includes(extension)) return 'Формат файла не поддерживается.';
  if (!file.size) return 'Файл пуст.';
  if (file.size > adaptationFileLimit) return 'Максимальный размер файла — 50 МБ.';
  try {
    if (extension === 'pdf' && !(await file.slice(0, 1024).text()).includes('%PDF-')) return 'Файл не похож на PDF.';
    if (extension === 'docx' && !await officeArchiveHas(file, 'word/document.xml')) return 'Файл не похож на документ Word.';
    if (extension === 'pptx' && !await officeArchiveHas(file, 'ppt/presentation.xml')) return 'Файл не похож на презентацию PowerPoint.';
  } catch {
    return 'Не удалось прочитать файл.';
  }
  return '';
}
