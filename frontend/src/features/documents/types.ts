export const documentTypes = ['План работы', 'Отчёт', 'Заявление', 'Служебная записка'] as const;
export const documentStatuses = ['Черновик', 'На согласовании', 'Согласован'] as const;

export interface SchoolDocument {
  id: string;
  title: string;
  type: (typeof documentTypes)[number];
  status: (typeof documentStatuses)[number];
  className: string;
  subject: string;
  text: string;
  file?: File;
  author: string;
}
