import { adaptationFileError, adaptationTextLimit, type AdaptationInput, type AdaptationRequest, type AdaptationResult } from './adaptation';
import { mockAdaptation } from './mockAdaptation';

const endpoint = '/api/material-adaptations';

function isResult(value: unknown): value is Omit<AdaptationResult, 'notice'> {
  if (!value || typeof value !== 'object' || !('title' in value) || !('sections' in value)) return false;
  return typeof value.title === 'string' && Boolean(value.title.trim()) && value.title.length <= 180
    && Array.isArray(value.sections) && value.sections.length > 0 && value.sections.length <= 20
    && value.sections.every((section: unknown) => Boolean(section) && typeof section === 'object' && section !== null
      && 'title' in section && typeof section.title === 'string' && Boolean(section.title.trim()) && section.title.length <= 180
      && 'items' in section && Array.isArray(section.items) && section.items.length > 0 && section.items.length <= 100
      && section.items.every((item: unknown) => typeof item === 'string' && Boolean(item.trim()) && item.length <= 5_000));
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

  const { source, ...options } = input;
  const metadata: AdaptationRequest = {
    ...options,
    source: source.kind === 'file' ? { kind: 'file' }
      : source.kind === 'library' ? { kind: 'library', materialId: source.materialId } : source,
  };
  const attachment = 'file' in source ? source.file : undefined;
  // Local library uploads have device-only IDs, so send their bytes as a file source.
  if (attachment) {
    const error = adaptationFileError(attachment);
    if (error) throw new Error(error);
    metadata.source = { kind: 'file' };
  }
  const body = new FormData();
  body.set('request', JSON.stringify(metadata));
  if (attachment) body.set('file', attachment);
  const response = await fetch(endpoint, { method: 'POST', body, signal, headers: { Accept: 'application/json' } });
  if (!response.ok) {
    if (response.status === 413) throw new Error('Источник превышает допустимый размер.');
    if (response.status === 415 || response.status === 422) throw new Error('Сервер не смог обработать источник. Проверьте данные или выберите другой материал.');
    if (response.status === 401 || response.status === 403) throw new Error('Нет доступа к преобразованию материала.');
    if (response.status === 404) throw new Error('Источник или сервис преобразования недоступен.');
    if (response.status === 429) throw new Error('Слишком много запросов. Повторите попытку позже.');
    throw new Error('Сервис преобразования временно недоступен.');
  }
  const result: unknown = await response.json().catch(() => null);
  if (!isResult(result)) throw new Error('Сервис вернул результат в неверном формате.');
  return { title: result.title, sections: result.sections };
}
