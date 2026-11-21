import { buildDocx, type DocxParagraph } from '../../shared/docx';
import { requestSlideDeck } from '../../shared/backend';
import { currentEngine } from '../../shared/engine';
import { defaultCriteria, type TaskDraft } from '../tasks/types';
import { formatTaskDescription } from '../tasks/createTaskDraft';
import type { HomeToolCard } from './homeAssistant';

const keyStart = /^\s*(?:ключ|ответы)(?![\p{L}\p{N}])/iu;
const keyHead = /^\s*(?:ключ|ответы)\s*[:.\-—]?\s*/iu;
const choice = /^[а-е]\)/u;
const numbered = /^\d+\s*[.)]\s/u;

type Section = { title: string; items: string[] };

export type TestParts = { questions: string[]; answers: string[] };

function cardSections(card: HomeToolCard): Section[] {
  return card.sections.length ? card.sections : [{ title: card.title, items: card.items }];
}

/** Вопросы теста и ответы к ним. Ответы начинаются со строки «Ключ: …». */
export function testParts(card: HomeToolCard): TestParts {
  const lines = cardSections(card).flatMap((section) => section.items);
  const at = lines.findIndex((line) => keyStart.test(line));
  const questions = at < 0 ? lines : lines.slice(0, at);
  const rest = at < 0 ? [] : lines.slice(at);
  const answers = rest
    .flatMap((line, index) => (index === 0 ? line.replace(keyHead, '') : line).split(/;|,\s*(?=\d+\s*[—–-])/u))
    .map((part) => part.trim())
    .filter(Boolean);
  return { questions, answers };
}

/** Каждый вопрос вместе с вариантами ответов одной строкой. */
function groupQuestions(lines: readonly string[]): string[] {
  const grouped: string[] = [];
  for (const line of lines) {
    const last = grouped.length - 1;
    if (choice.test(line) && last >= 0) grouped[last] = `${grouped[last]} ${line}`;
    else grouped.push(line);
  }
  return grouped;
}

export function hasAnswers(card: HomeToolCard): boolean {
  return card.tool === 'test' && testParts(card).answers.length > 0;
}

const stripNumber = (line: string) => line.replace(numbered, '');

function listParagraphs(items: readonly string[], numberAll: boolean): DocxParagraph[] {
  const many = items.length > 1;
  let count = 0;
  return items.map((line) => {
    if (choice.test(line)) return { text: line, indent: 567, after: 40 };
    count += 1;
    if (!numberAll || !many) return { text: line };
    return { text: numbered.test(line) ? line : `${count}. ${line}` };
  });
}

const studentLine: DocxParagraph = { text: 'Фамилия, имя: ______________________________   Класс: ________   Дата: ____________', after: 240 };

export function workParagraphs(card: HomeToolCard, withAnswers: boolean): DocxParagraph[] {
  const out: DocxParagraph[] = [{ text: card.title, bold: true, size: 16, center: true, after: 200 }];
  if (card.tool === 'test') {
    const { questions, answers } = testParts(card);
    out.push(studentLine);
    let count = 0;
    for (const line of questions) {
      if (choice.test(line)) {
        out.push({ text: line, indent: 567, after: 40 });
        continue;
      }
      count += 1;
      out.push({ text: numbered.test(line) ? line : `${count}. ${line}`, after: 80 });
    }
    if (withAnswers && answers.length) {
      out.push({ text: 'Ответы для учителя', bold: true, size: 14, pageBreakBefore: true, after: 160 });
      for (const answer of answers) out.push({ text: answer, after: 60 });
    }
    return out;
  }
  if (card.tool === 'worksheet') out.push(studentLine);
  for (const section of cardSections(card)) {
    if (section.title && section.title !== card.title) out.push({ text: section.title, bold: true, size: 14, after: 100 });
    out.push(...listParagraphs(section.items, card.tool === 'worksheet'));
  }
  return out;
}

export const safeName = (title: string) => (
  title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Материал UrokAI'
);

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export async function downloadWork(card: HomeToolCard, withAnswers: boolean): Promise<void> {
  if (card.tool === 'presentation') {
    const slides = card.slides.length ? card.slides : card.items.map((title) => ({ title, body: '' }));
    if (!slides.length) throw new Error('В презентации нет слайдов.');
    const built = await requestSlideDeck(card.title, currentEngine(), slides, card.draw === true);
    const blob = await fetch(built.url).then((response) => response.blob());
    URL.revokeObjectURL(built.url);
    save(blob, built.name);
    return;
  }
  const suffix = card.tool === 'test' ? (withAnswers ? ' (с ответами)' : ' (для учеников)') : '';
  save(buildDocx(workParagraphs(card, withAnswers)), `${safeName(card.title)}${suffix}.docx`);
}

/** Черновик задания для учеников: вопросы без ключа, ответы уходят в критерии проверки. */
export function taskDraftFrom(card: HomeToolCard, className: string): TaskDraft {
  const test = card.tool === 'test';
  const base = { title: card.title.slice(0, 100), topic: card.title.slice(0, 100), className, subject: '', dueDate: '', status: 'draft' as const };
  if (test) {
    const { questions, answers } = testParts(card);
    const items = groupQuestions(questions).map(stripNumber);
    const criteria = answers.length
      ? [`Верные ответы: ${answers.join('; ')}`, 'Дан ответ на каждый вопрос']
      : ['Дан ответ на каждый вопрос', 'Ответы соответствуют формулировкам вопросов'];
    return { ...base, type: 'test', items, criteria, description: formatTaskDescription(items, '', 'test') };
  }
  const skipped = /^(?:рефлексия|ключ|ответы)/iu;
  const picked = cardSections(card).filter((section) => !skipped.test(section.title)).flatMap((section) => section.items);
  const items = (picked.length ? picked : card.items).map(stripNumber);
  return { ...base, type: 'homework', items, criteria: [...defaultCriteria], description: formatTaskDescription(items, '', 'homework') };
}
