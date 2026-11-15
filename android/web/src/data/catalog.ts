import { studentName } from "./homework";

export type SubjectRule = { name: string; formats: string[] };

/** Какие форматы можно сдать по предмету. Шаблон до бэка. */
export const subjectRules: SubjectRule[] = [
  { name: "Математика", formats: ["pdf", "jpg", "jpeg", "png"] },
  { name: "Русский язык", formats: ["pdf", "doc", "docx"] },
  { name: "Литература", formats: ["pdf", "doc", "docx"] },
  { name: "Английский язык", formats: ["pdf", "doc", "docx", "mp3"] },
  { name: "История", formats: ["pdf", "doc", "docx", "pptx"] },
  { name: "Биология", formats: ["pdf", "jpg", "jpeg", "png"] },
  { name: "Физика", formats: ["pdf", "jpg", "jpeg", "png"] },
  { name: "Информатика", formats: ["pdf", "py", "zip", "txt"] },
];

export const classTree: { number: string; letters: string[] }[] = [
  { number: "5", letters: ["А", "Б"] },
  { number: "6", letters: ["А", "В"] },
  { number: "7", letters: ["А", "Б"] },
  { number: "8", letters: ["А", "Г"] },
  { number: "9", letters: ["Б", "В"] },
  { number: "10", letters: ["А"] },
  { number: "11", letters: ["А", "Б"] },
];

type Person = { name: string; number: string; letter: string };

const people: Person[] = [
  { name: "Орлов Павел Андреевич", number: "5", letter: "А" },
  { name: "Исаева Мария Львовна", number: "5", letter: "А" },
  { name: "Кузьмин Егор Витальевич", number: "5", letter: "Б" },
  { name: "Попова Вера Семёновна", number: "6", letter: "А" },
  { name: "Фролова Алиса Ильинична", number: "6", letter: "В" },
  { name: "Соколова Анна Игоревна", number: "7", letter: "А" },
  { name: "Тихонов Илья Борисович", number: "7", letter: "А" },
  { name: "Григорьев Максим Олегович", number: "7", letter: "Б" },
  { name: "Павлова Арина Денисовна", number: "8", letter: "А" },
  { name: studentName, number: "8", letter: "Г" },
  { name: "Смирнова Дарья Олеговна", number: "8", letter: "Г" },
  { name: "Волков Артём Игоревич", number: "8", letter: "Г" },
  { name: "Белова Кира Андреевна", number: "8", letter: "Г" },
  { name: "Морозов Никита Павлович", number: "8", letter: "Г" },
  { name: "Егорова Софья Денисовна", number: "8", letter: "Г" },
  { name: "Лебедев Глеб Сергеевич", number: "8", letter: "Г" },
  { name: "Кузнецова Мария Олеговна", number: "9", letter: "Б" },
  { name: "Зайцев Олег Романович", number: "9", letter: "Б" },
  { name: "Никитина Ольга Петровна", number: "9", letter: "В" },
  { name: "Петров Илья Сергеевич", number: "10", letter: "А" },
  { name: "Романова Дарья Игоревна", number: "10", letter: "А" },
  { name: "Новикова Елена Викторовна", number: "11", letter: "А" },
  { name: "Серов Кирилл Антонович", number: "11", letter: "Б" },
];

const topics: Record<string, string[]> = {
  "Математика": ["Квадратные уравнения", "Теорема Пифагора", "Проценты и доли", "Системы уравнений", "Площадь фигур", "Признаки делимости"],
  "Русский язык": ["Сочинение-рассуждение", "Н и НН", "Сжатое изложение", "Синтаксический разбор"],
  "Литература": ["Отзыв о рассказе", "Характеристика героя", "Стихотворение наизусть", "Сравнительный анализ"],
  "Английский язык": ["Аудирование Unit 4", "Письмо другу", "Лексика: путешествия", "Диалог в магазине"],
  "История": ["Реформы Петра I", "Конспект параграфа", "Карта походов", "Эссе по источнику"],
  "Биология": ["Строение клетки", "Фотосинтез", "Лабораторная: лист", "Пищевые цепи"],
  "Физика": ["Закон Ома", "Лабораторная: плотность", "График движения", "Силы в природе"],
  "Информатика": ["Линейный алгоритм", "Цикл for", "Мини-проект", "Таблица истинности"],
};

export type MarkRow = {
  topic: string;
  number: string;
  score: number | null;
  state: string;
};

const kozlovMath: MarkRow[] = [
  { topic: "Квадратные уравнения", number: "14", score: null, state: "Загружена" },
  { topic: "Теорема Пифагора", number: "9", score: null, state: "Проверяет ИИ" },
  { topic: "Проценты и доли", number: "6", score: null, state: "Ждёт решения" },
  { topic: "Системы уравнений", number: "8", score: 4, state: "Проверена" },
  { topic: "Признаки делимости", number: "2", score: 5, state: "В журнале" },
  { topic: "Площадь фигур", number: "7", score: 3, state: "В журнале" },
];

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

export function formatsFor(subject: string): string[] {
  return subjectRules.find((rule) => rule.name === subject)?.formats ?? ["pdf"];
}

export function formatAllowed(subject: string, fileName: string): boolean {
  return formatsFor(subject).includes(fileExtension(fileName));
}

export function formatsLabel(subject: string): string {
  return formatsFor(subject).map((item) => item.toUpperCase()).join(", ");
}

export function lettersOf(number: string): string[] {
  return classTree.find((item) => item.number === number)?.letters ?? [];
}

export function studentsOf(number: string, letter: string): Person[] {
  return people.filter((item) => item.number === number && item.letter === letter);
}

export function subjectsOf(number: string): string[] {
  const year = Number(number);
  return subjectRules
    .filter((rule) => {
      if (rule.name === "История" || rule.name === "Биология") return year >= 7;
      if (rule.name === "Физика" || rule.name === "Информатика") return year >= 8;
      return true;
    })
    .map((rule) => rule.name);
}

export function journalRows(name: string, subject: string): MarkRow[] {
  if (name === studentName && subject === "Математика") return kozlovMath;
  const list = topics[subject] ?? topics["Математика"];
  return list.map((topic, index) => {
    const seed = hash(`${name}|${subject}|${index}`);
    const graded = seed % 5 !== 0;
    return {
      topic,
      number: String(index + 1),
      score: graded ? 2 + (seed % 4) : null,
      state: graded ? (seed % 2 === 0 ? "В журнале" : "Проверена") : "Ждёт решения",
    };
  });
}

function hash(value: string): number {
  let result = 0;
  for (const char of value) result = (result * 33 + char.charCodeAt(0)) % 997;
  return result;
}
