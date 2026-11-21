export const grades = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;

const schoolStages = [
  { label: 'Начальная школа', from: 1, to: 4 },
  { label: 'Средняя школа', from: 5, to: 9 },
  { label: 'Старшая школа', from: 10, to: 11 },
] as const;

const classLetters = ['А', 'Б', 'В', 'Г', 'Д', 'Е'] as const;

const letterForGrade = (grade: number) => {
  let value = Math.imul(grade, 1664525) + 1013904223;
  value >>>= 0;
  return classLetters[value % classLetters.length] ?? 'А';
};

export const schoolClassList = grades.map((grade) => ({
  id: `grade-${grade}`,
  grade,
  name: `${grade}${letterForGrade(grade)}`,
}));

export const classByGrade = (grade: number) => {
  const found = schoolClassList.find((item) => item.grade === grade);
  if (!found) throw new Error('Нет такого класса');
  return found;
};

export const subjects = [
  { name: 'Русский язык', from: 1, to: 11 },
  { name: 'Математика', from: 1, to: 11 },
  { name: 'Литературное чтение', from: 1, to: 4 },
  { name: 'Окружающий мир', from: 1, to: 4 },
  { name: 'Английский язык', from: 2, to: 11 },
  { name: 'История', from: 5, to: 11 },
  { name: 'География', from: 5, to: 11 },
  { name: 'Биология', from: 5, to: 11 },
  { name: 'Физика', from: 7, to: 11 },
  { name: 'ИЗО', from: 1, to: 7 },
] as const;

export const gradeOf = (name: string) => Number(/^\d+/u.exec(name)?.[0] ?? 0);

export function subjectsFor(className: string, teacherSubjects: readonly string[]) {
  const grade = gradeOf(className);
  return subjects.filter(({ name, from, to }) => teacherSubjects.includes(name) && (!grade || (grade >= from && grade <= to)));
}

export const classGroups = <T extends { name: string }>(classes: readonly T[]) =>
  schoolStages.map(({ label, from, to }) => ({
    label,
    classes: classes.filter(({ name }) => {
      const grade = gradeOf(name);
      return grade >= from && grade <= to;
    })
      .sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true })),
  }));
