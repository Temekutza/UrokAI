export const grades = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;

const schoolStages = [
  { label: 'Начальная школа', from: 1, to: 4 },
  { label: 'Средняя школа', from: 5, to: 9 },
] as const;

export const subjects = [
  { name: 'Русский язык', from: 1, to: 9 },
  { name: 'Математика', from: 1, to: 9 },
  { name: 'Литературное чтение', from: 1, to: 4 },
  { name: 'Окружающий мир', from: 1, to: 4 },
  { name: 'Иностранный язык', from: 2, to: 9 },
  { name: 'Литература', from: 5, to: 9 },
  { name: 'История', from: 5, to: 9 },
  { name: 'География', from: 5, to: 9 },
  { name: 'Биология', from: 5, to: 9 },
  { name: 'Информатика', from: 7, to: 9 },
  { name: 'Физика', from: 7, to: 9 },
  { name: 'Химия', from: 8, to: 9 },
  { name: 'Обществознание', from: 9, to: 9 },
  { name: 'ИЗО', from: 1, to: 7 },
  { name: 'Музыка', from: 1, to: 8 },
  { name: 'Труд (технология)', from: 1, to: 9 },
  { name: 'Физическая культура', from: 1, to: 9 },
  { name: 'Основы безопасности и защиты Родины', from: 8, to: 9 },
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
