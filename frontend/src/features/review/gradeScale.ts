export type ScaleGrade = 2 | 3 | 4 | 5;

export type WorkKind = 'test' | 'control' | 'dictation' | 'essay' | 'oral' | 'lab' | 'project' | 'homework';

export interface ScaleCheck {
  label?: string;
  result: 'teacher' | 'match' | 'missing';
  teacherDecision?: 'accepted' | 'rejected';
}

interface Tally {
  credited: number;
  failed: number;
  open: number;
}

const kindNames: Record<WorkKind, string> = {
  test: 'Тест',
  control: 'Контрольная',
  dictation: 'Диктант',
  essay: 'Сочинение',
  oral: 'Устный ответ',
  lab: 'Лабораторная работа',
  project: 'Проект',
  homework: 'Домашняя работа',
};

export function workKindOf(taskType: string | undefined, title: string): WorkKind {
  const text = title.toLocaleLowerCase('ru');
  if (taskType === 'test' || text.includes('тест')) return 'test';
  if (taskType === 'assessment' || text.includes('контрольн')) return 'control';
  if (text.includes('диктант')) return 'dictation';
  if (text.includes('сочинен') || text.includes('изложен')) return 'essay';
  if (text.includes('лаборатор') || text.includes('практическ')) return 'lab';
  if (text.includes('проект')) return 'project';
  if (text.includes('устн') || /зач[её]т/u.test(text)) return 'oral';
  return 'homework';
}

function outcome(item: ScaleCheck): 'credited' | 'failed' | 'open' {
  if (item.teacherDecision === 'accepted') return 'credited';
  if (item.teacherDecision === 'rejected') return 'failed';
  if (item.result === 'match') return 'credited';
  if (item.result === 'missing') return 'failed';
  return 'open';
}

function tally(items: readonly ScaleCheck[]): Tally {
  const counts: Tally = { credited: 0, failed: 0, open: 0 };
  for (const item of items) counts[outcome(item)]++;
  return counts;
}

function percent(credited: number, total: number): number {
  return credited * 100 / total;
}

function testGrade(ratio: number): ScaleGrade {
  if (ratio >= 90) return 5;
  if (ratio >= 70) return 4;
  if (ratio >= 50) return 3;
  return 2;
}

function controlGrade(credited: number, failed: number): ScaleGrade {
  if (failed === 0) return 5;
  if (failed === 1 && credited > 0) return 4;
  if (credited > failed) return 3;
  return 2;
}

function oralGrade(credited: number, failed: number): ScaleGrade {
  if (failed === 0) return 5;
  if (failed <= 2 && credited > failed) return 4;
  if (credited > failed) return 3;
  return 2;
}

function dictationGrade(ortho: number, punct: number): ScaleGrade {
  if ((ortho === 0 && punct <= 1) || (ortho === 1 && punct === 0)) return 5;
  if ((ortho <= 2 && punct <= 2) || (ortho <= 1 && punct <= 3) || (ortho === 0 && punct <= 4)) return 4;
  if ((ortho <= 4 && punct <= 4) || (ortho <= 3 && punct <= 5) || (ortho === 0 && punct <= 7)) return 3;
  return 2;
}

function essayBand(contentRatio: number, literacyErrors: number): ScaleGrade {
  const content: ScaleGrade = contentRatio >= 100 ? 5 : contentRatio >= 75 ? 4 : contentRatio >= 50 ? 3 : 2;
  const literacy: ScaleGrade = literacyErrors <= 1 ? 5 : literacyErrors <= 3 ? 4 : literacyErrors <= 5 ? 3 : 2;
  return Math.min(content, literacy) as ScaleGrade;
}

function openNote(open: number): string {
  return open > 0 ? ` Не отмечено критериев: ${open}, они считаются не зачтёнными.` : '';
}

function countedReason(kind: WorkKind, rule: string, grade: ScaleGrade, counts: Tally & { total: number }): string {
  return `${kindNames[kind]}: зачтено ${counts.credited} из ${counts.total}. ${rule} Оценка ${grade}.${openNote(counts.open)}`;
}

function scored(criteria: readonly ScaleCheck[]): Tally & { total: number; missed: number } {
  const counts = tally(criteria);
  const total = criteria.length;
  return { ...counts, total, missed: total - counts.credited };
}

export function recommendFromScale(input: {
  criteria: readonly ScaleCheck[];
  title: string;
  taskType?: string;
}): { grade: ScaleGrade; reason: string } | null {
  if (input.criteria.length === 0) return null;
  const kind = workKindOf(input.taskType, input.title);
  const counts = scored(input.criteria);
  if (kind === 'dictation') return dictationRecommendation(input.criteria, counts);
  if (kind === 'essay') return essayRecommendation(input.criteria, counts);
  if (kind === 'test') {
    const ratio = percent(counts.credited, counts.total);
    const grade = testGrade(ratio);
    const shown = Number.isInteger(ratio) ? String(ratio) : ratio.toFixed(1).replace('.', ',');
    return {
      grade,
      reason: `${kindNames.test}: верно ${counts.credited} из ${counts.total} (${shown}%). Шкала 90/70/50 — оценка ${grade}.${openNote(counts.open)}`,
    };
  }
  if (kind === 'control') {
    const grade = controlGrade(counts.credited, counts.missed);
    return { grade, reason: countedReason(kind, 'Каждый не зачтённый критерий — ошибка: 0 — «5», 1 — «4», больше половины верно — «3», иначе «2».', grade, counts) };
  }
  if (kind === 'lab') {
    const grade = controlGrade(counts.credited, counts.missed);
    return { grade, reason: countedReason(kind, '0 ошибок — «5», одна — «4», больше половины верно — «3», две и больше — «2».', grade, counts) };
  }
  if (kind === 'project') {
    const grade = controlGrade(counts.credited, counts.missed);
    return { grade, reason: countedReason(kind, 'Все критерии зачтены — «5», одно отклонение — «4», больше половины — «3», иначе «2».', grade, counts) };
  }
  const grade = oralGrade(counts.credited, counts.missed);
  const rule = kind === 'homework'
    ? 'Отдельной шкалы для домашней работы нет, взята шкала устного ответа: без пропусков — «5», 1–2 — «4», больше половины — «3», иначе «2».'
    : 'Без пропусков — «5», 1–2 недочёта — «4», больше половины — «3», иначе «2».';
  return { grade, reason: countedReason(kind, rule, grade, counts) };
}

function dictationRecommendation(criteria: readonly ScaleCheck[], counts: Tally & { total: number }): { grade: ScaleGrade; reason: string } {
  let ortho = 0;
  let punct = 0;
  let plain = 0;
  for (const item of criteria) {
    if (outcome(item) === 'credited') continue;
    const label = (item.label ?? '').toLocaleLowerCase('ru');
    const spelling = label.includes('орфограф');
    const punctuation = label.includes('пунктуац');
    if (punctuation && !spelling) punct++;
    else if (spelling && !punctuation) ortho++;
    else plain++;
  }
  ortho += plain;
  const grade = dictationGrade(ortho, punct);
  const note = plain > 0 ? ' Критерии без пометки «орфография» или «пунктуация» посчитаны как орфографические ошибки.' : '';
  return {
    grade,
    reason: `Диктант: орфографических ошибок ${ortho}, пунктуационных ${punct}. По таблице 0/1 — «5», 2/2 — «4», 4/4 — «3», выше — «2». Оценка ${grade}.${note}${openNote(counts.open)}`,
  };
}

function essaySide(label: string): 'content' | 'literacy' | 'other' {
  const aboutLiteracy = /грамот|орфограф|пунктуац|граммат|речев/u.test(label);
  const aboutContent = /содержан|тем[аеуы]|логич|связн|полнот/u.test(label);
  if (aboutLiteracy && !aboutContent) return 'literacy';
  if (aboutContent && !aboutLiteracy) return 'content';
  return 'other';
}

function essayRecommendation(criteria: readonly ScaleCheck[], counts: Tally & { total: number }): { grade: ScaleGrade; reason: string } {
  const content = criteria.filter((item) => essaySide((item.label ?? '').toLocaleLowerCase('ru')) === 'content');
  const literacy = criteria.filter((item) => essaySide((item.label ?? '').toLocaleLowerCase('ru')) === 'literacy');
  if (content.length > 0 && literacy.length > 0 && content.length + literacy.length === criteria.length) {
    const contentCredited = tally(content).credited;
    const literacyErrors = literacy.length - tally(literacy).credited;
    const ratio = percent(contentCredited, content.length);
    const grade = essayBand(ratio, literacyErrors);
    return {
      grade,
      reason: `Сочинение: содержание ${contentCredited} из ${content.length}, ошибок грамотности ${literacyErrors}. Итог — худшая из двух половин шкалы, оценка ${grade}.${openNote(counts.open)}`,
    };
  }
  const literacyErrors = literacy.reduce((sum, item) => sum + (outcome(item) === 'credited' ? 0 : 1), 0);
  const ratio = percent(counts.credited, counts.total);
  const grade = essayBand(ratio, literacy.length > 0 ? literacyErrors : 0);
  const literacyNote = literacy.length > 0
    ? `ошибок грамотности ${literacyErrors}`
    : 'критериев грамотности нет, эта половина не снижает оценку';
  return {
    grade,
    reason: `Сочинение: зачтено ${counts.credited} из ${counts.total}, ${literacyNote}. Итог — худшая из двух половин шкалы, оценка ${grade}.${openNote(counts.open)}`,
  };
}
