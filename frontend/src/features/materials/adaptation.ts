export const adaptationTypes = { test: 'Тест', worksheet: 'Рабочий лист', questions: 'Вопросы для повторения', lesson: 'План урока' } as const;
export const adaptationLengths = { short: 'Краткий', standard: 'Стандартный', extended: 'Расширенный' } as const;
export const adaptationFileLimit = 50_000_000;
export const adaptationTextLimit = 20_000;
export const adaptationInstructionLimit = 1_000;
export const adaptationFileExtensions = ['pdf', 'docx', 'pptx'] as const;

export type AdaptationType = keyof typeof adaptationTypes;
export type AdaptationLength = keyof typeof adaptationLengths;

export const adaptationQuestionCounts = [3, 5, 8, 10, 12] as const;
export const adaptationDifficulties = { basic: 'Базовая', standard: 'Средняя', advanced: 'Повышенная' } as const;
export type AdaptationDifficulty = keyof typeof adaptationDifficulties;
export type AdaptationQuestionCount = (typeof adaptationQuestionCounts)[number];

type AdaptationSource = { kind: 'file' } | { kind: 'text'; text: string } | { kind: 'library'; materialId: string } | { kind: 'topic'; topic: string };

export interface AdaptationRequest {
  source: AdaptationSource;
  classId: string;
  subject: string;
  type: AdaptationType;
  length: AdaptationLength;
  withAnswers: boolean;
  withCriteria: boolean;
  instruction: string;
  questionCount?: AdaptationQuestionCount;
  difficulty?: AdaptationDifficulty;
}

export type AdaptationInput = Omit<AdaptationRequest, 'source'> & {
  source: (Extract<AdaptationSource, { kind: 'file' }> & { file: File })
    | (Extract<AdaptationSource, { kind: 'library' }> & { title: string; description: string; file?: File })
    | Extract<AdaptationSource, { kind: 'text' | 'topic' }>;
};

export interface AdaptationResult {
  title: string;
  sections: { title: string; items: string[] }[];
  notice?: string;
}

export function adaptationFileError(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (!file.name.includes('.') || !adaptationFileExtensions.some((format) => format === extension)) return 'Выберите файл PDF, DOCX или PPTX.';
  if (!file.size) return 'Файл пуст. Выберите другой файл.';
  if (file.size > adaptationFileLimit) return 'Файл должен быть не больше 50 МБ.';
  return '';
}
