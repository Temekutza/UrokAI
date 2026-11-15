export type HomeworkStatus = "waiting" | "ai" | "new" | "checked" | "unreadable" | "unsure" | "returned";

export const studentName = "Козлов Тимофей Маркович";

export function isClosed(status: HomeworkStatus): boolean {
  return status === "checked" || status === "returned";
}

export function processStep(status: HomeworkStatus): number {
  if (status === "new" || status === "unreadable") return 1;
  if (status === "ai") return 3;
  if (status === "waiting" || status === "unsure") return 4;
  if (status === "checked") return 5;
  return 6;
}

export type HomeworkItem = {
  id: string;
  studentName: string;
  topic: string;
  assignmentNumber: string;
  status: HomeworkStatus;
  score: number | null;
  grade: string;
  submittedAt: string;
};

export const grades = ["5А", "6В", "7А", "8Г", "9Б", "10А", "11А"] as const;

export const statuses: HomeworkStatus[] = ["new", "ai", "waiting", "unreadable", "unsure", "checked", "returned"];

function stamp(dayOffset: number, hours: number, minutes: number): string {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

function work(
  id: string,
  studentName: string,
  topic: string,
  assignmentNumber: string,
  status: HomeworkStatus,
  score: number | null,
  grade: string,
  dayOffset: number,
  hours: number,
  minutes: number,
): HomeworkItem {
  return { id, studentName, topic, assignmentNumber, status, score, grade, submittedAt: stamp(dayOffset, hours, minutes) };
}

/** Статический шаблон списка. Потом заменится данными с бэка. */
export function createHomework(): HomeworkItem[] {
  return [
    work("hw-1", studentName, "Квадратные уравнения", "14", "new", null, "8Г", 0, 10, 12),
    work("hw-2", studentName, "Теорема Пифагора", "9", "ai", null, "8Г", 0, 9, 4),
    work("hw-3", studentName, "Проценты и доли", "6", "waiting", null, "8Г", 0, 8, 21),
    work("hw-4", studentName, "Скан тетради: дроби", "11", "unreadable", null, "8Г", -1, 19, 40),
    work("hw-5", studentName, "Олимпиадная задача", "3", "unsure", null, "8Г", -1, 16, 15),
    work("hw-6", studentName, "Системы уравнений", "8", "checked", 4, "8Г", -2, 13, 5),
    work("hw-7", studentName, "Признаки делимости", "2", "returned", 5, "8Г", -3, 11, 30),
    work("hw-8", studentName, "Площадь фигур", "7", "returned", 3, "8Г", -4, 18, 45),

    work("hw-9", "Смирнова Дарья Олеговна", "Обыкновенные дроби", "4", "waiting", null, "8Г", 0, 11, 18),
    work("hw-10", "Волков Артём Игоревич", "Степени с натуральным показателем", "12", "ai", null, "8Г", 0, 9, 47),
    work("hw-11", "Белова Кира Андреевна", "Координатная плоскость", "5", "returned", 4, "8Г", -1, 14, 22),
    work("hw-12", "Морозов Никита Павлович", "Текстовые задачи", "10", "unreadable", null, "8Г", -1, 8, 5),
    work("hw-13", "Егорова Софья Денисовна", "Модуль числа", "1", "unsure", null, "8Г", -2, 17, 50),
    work("hw-14", "Лебедев Глеб Сергеевич", "Пропорции", "13", "checked", 5, "8Г", -2, 12, 10),

    work("hw-15", "Орлов Павел Андреевич", "Таблица умножения", "2", "new", null, "5А", 0, 8, 15),
    work("hw-16", "Фролова Алиса Ильинична", "Умножение дробей", "6", "ai", null, "6В", -1, 15, 35),
    work("hw-17", "Соколова Анна Игоревна", "Дроби и доли", "4", "returned", 4, "7А", -1, 18, 20),
    work("hw-18", "Кузнецова Мария Олеговна", "Проценты", "3", "waiting", null, "9Б", -1, 16, 40),
    work("hw-19", "Петров Илья Сергеевич", "Линейные уравнения", "7", "checked", 3, "10А", 0, 11, 5),
    work("hw-20", "Новикова Елена Викторовна", "Производная функции", "9", "unsure", null, "11А", -2, 12, 10),
  ];
}

export function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase();
}

export function formatGrade(code: string): string {
  if (code.length < 2) return code;
  return `${code.slice(0, -1)} «${code.slice(-1)}»`;
}
