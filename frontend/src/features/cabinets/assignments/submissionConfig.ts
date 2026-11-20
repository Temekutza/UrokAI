const megabyte = 1024 * 1024;
export const submissionLimits = {
  extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'pdf', 'doc', 'docx', 'odt', 'xls', 'xlsx', 'ods', 'ppt', 'pptx', 'odp', 'txt'],
  perFile: 15 * megabyte,
  total: 60 * megabyte,
  commentLength: 1200,
};
export const submissionAccept = submissionLimits.extensions.map((type) => '.' + type).join(',');
export const submissionHint = 'Фото, PDF и офисные документы. До 15 МБ на файл, до 60 МБ на работу.';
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
  if (file.size > submissionLimits.perFile) return 'файл больше 15 МБ';
  return '';
}

export function submissionProblem(files: readonly File[], comment: string) {
  if (!files.length) return 'Прикрепите хотя бы один файл.';
  for (const file of files) {
    const problem = fileProblem(file);
    if (problem) return file.name + ' · ' + problem;
  }
  if (files.reduce((size, file) => size + file.size, 0) > submissionLimits.total) return 'Общий размер файлов больше 60 МБ.';
  if (new Set(files.map(fileKey)).size !== files.length) return 'Уберите повторяющиеся файлы.';
  if (comment.length > submissionLimits.commentLength) return 'Комментарий слишком длинный.';
  return '';
}

