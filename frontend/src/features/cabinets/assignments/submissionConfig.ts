const megabyte = 1024 * 1024;
export const submissionLimits = {
  extensions: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'pdf'],
  maxFiles: 8,
  perFile: 20 * megabyte,
  total: 60 * megabyte,
  commentLength: 1200,
};
export const submissionAccept = submissionLimits.extensions.map((type) => '.' + type).join(',');
export const submissionHint = 'JPG, PNG, WebP, HEIC/HEIF или PDF. До 20 МБ на файл.';
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
export function formatFileSize(bytes: number) {
  if (bytes >= megabyte) return number.format(bytes / megabyte) + ' МБ';
  if (bytes >= 1024) return number.format(bytes / 1024) + ' КБ';
  return bytes + ' Б';
}
export const fileKey = (file: File) => JSON.stringify([file.name, file.size, file.lastModified]);

export function fileProblem(file: File) {
  const extension = file.name.toLowerCase().split('.').at(-1);
  if (!file.name.includes('.') || !extension || !submissionLimits.extensions.includes(extension)) return 'формат файла не поддерживается';
  if (!file.size) return 'файл пуст';
  if (file.size > submissionLimits.perFile) return 'файл больше 20 МБ';
  return '';
}

export function submissionProblem(files: readonly File[], comment: string) {
  if (!files.length) return 'Прикрепите хотя бы один файл.';
  if (files.length > submissionLimits.maxFiles) return 'Можно добавить не больше 8 файлов.';
  for (const file of files) {
    const problem = fileProblem(file);
    if (problem) return file.name + ' · ' + problem;
  }
  if (files.reduce((size, file) => size + file.size, 0) > submissionLimits.total) return 'Общий размер файлов больше 60 МБ.';
  if (new Set(files.map(fileKey)).size !== files.length) return 'Уберите повторяющиеся файлы.';
  if (comment.length > submissionLimits.commentLength) return 'Комментарий слишком длинный.';
  return '';
}

