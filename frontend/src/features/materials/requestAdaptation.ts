import { adaptationLengths, adaptationTextLimit, adaptationTypes, type AdaptationInput, type AdaptationResult } from './adaptation';
import { requestAssistant, requestDocument } from '../../shared/backend';
import { currentEngine } from '../../shared/engine';
import { mockAdaptation } from './mockAdaptation';

const backendFileLimit = 20 * 1024 * 1024;

function sourceText(input: AdaptationInput): string {
  if (input.source.kind === 'text') return input.source.text;
  if (input.source.kind === 'topic') return input.source.topic;
  if (input.source.kind === 'library') return [input.source.title, input.source.description].filter(Boolean).join('\n');
  return '';
}

function adaptationPrompt(input: AdaptationInput): string {
  const extras = [
    input.questionCount ? `Вопросов: ${input.questionCount}.` : '',
    input.difficulty ? `Сложность: ${input.difficulty}.` : '',
    input.withAnswers ? 'Добавь ответы.' : 'Ответы не добавляй.',
    input.withCriteria ? 'Добавь критерии проверки.' : '',
    input.instruction ? `Пожелание учителя: ${input.instruction}` : '',
  ].filter(Boolean).join(' ');
  return `Преобразуй учебный материал в формат «${adaptationTypes[input.type]}», объём «${adaptationLengths[input.length]}», предмет «${input.subject}». ${extras} Каждый пункт ответа — отдельная строка.`;
}

export async function requestAdaptation(input: AdaptationInput, signal: AbortSignal): Promise<AdaptationResult> {
  signal.throwIfAborted();
  if (input.source.kind === 'library' && input.source.file
    && (input.source.file.type === 'text/plain' || /\.txt$/iu.test(input.source.file.name))) {
    if (input.source.file.size > adaptationTextLimit * 4) throw new Error('Текст материала превышает 20 000 символов.');
    const text = (await input.source.file.text()).trim();
    signal.throwIfAborted();
    if (!text || text.length > adaptationTextLimit) throw new Error('Текст материала должен содержать от 1 до 20 000 символов.');
    input = { ...input, source: { kind: 'text', text } };
  }
  if (import.meta.env.VITE_MATERIAL_ADAPTATION_MODE !== 'api') return mockAdaptation(input);

  const attachment = 'file' in input.source ? input.source.file : undefined;
  if (attachment && attachment.size > backendFileLimit) throw new Error('Источник превышает допустимый размер.');
  const prompt = adaptationPrompt(input);
  const engine = currentEngine();
  const result = attachment
    ? await requestDocument(prompt, engine, [attachment], signal)
    : await requestAssistant(prompt, engine, sourceText(input).slice(0, 8000), signal);
  const items = result.items.map((item) => item.trim()).filter(Boolean).slice(0, 100);
  if (!result.title.trim() || !items.length) throw new Error('Сервис вернул результат в неверном формате.');
  return { title: result.title.slice(0, 180), sections: [{ title: result.title.slice(0, 180), items }] };
}
