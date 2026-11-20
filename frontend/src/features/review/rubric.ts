import { gradeOf } from '../sections/school';
import { defaultCriteria } from '../tasks/types';
import type { CriterionCheck, ReviewMetric, ReviewWork } from './types';

export function criterionHistory(criterion: CriterionCheck, work: ReviewWork, metrics: readonly ReviewMetric[]) {
  if (!work.assignmentId || criterion.result === 'teacher') return undefined;
  const gradeLevel = gradeOf(work.className);
  let total = 0;
  let accepted = 0;
  for (const metric of metrics) {
    if (metric.workId === work.id || metric.assignmentId !== work.assignmentId || metric.gradeLevel !== gradeLevel
      || metric.outcome !== 'completed') continue;
    for (const [index, check] of metric.checks.entries()) {
      if (metric.criterionLabels[index] !== criterion.label || check.result !== criterion.result || !check.teacherDecision) continue;
      total++;
      if (check.teacherDecision === 'accepted') accepted++;
    }
  }
  return total > 0 ? { total, accepted } : undefined;
}

export function checkCriteria(criteria: readonly string[] | undefined, answer: string): CriterionCheck[] {
  const normalize = (text: string) => text.toLocaleLowerCase('ru').replaceAll('ё', 'е').replace(/\s+/gu, ' ').trim();
  const text = normalize(answer);
  return (criteria?.length ? criteria : defaultCriteria).map((line, index) => {
    const [label, match] = line.split('|', 2).map((part) => part.trim());
    const phrase = normalize(match ?? '');
    const found = phrase && text ? text.includes(phrase) : undefined;
    return {
      id: `criterion-${index + 1}`,
      label: label || line,
      result: found === undefined ? 'teacher' : found ? 'match' : 'missing',
    };
  });
}
