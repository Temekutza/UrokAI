import { createId } from '../../../shared/createId';

export type SubmissionSource = 'camera' | 'gallery' | 'files';
export type ImageMode = 'original' | 'auto' | 'contrast';

export type ImageAdjustments = {
  rotation: 0 | 90 | 180 | 270;
  crop: { top: number; right: number; bottom: number; left: number };
  mode: ImageMode;
};

export type PreparedPage = {
  clientId: string;
  sourceFile: File;
  file: File;
  sourceType: SubmissionSource;
  previewUrl: string;
  width?: number;
  height?: number;
  warnings: string[];
  adjustments: ImageAdjustments;
  originalBytes: number;
  serverId?: number | undefined;
  progress: number;
  status: 'ready' | 'uploading' | 'uploaded' | 'error';
  error?: string | undefined;
};

export const defaultAdjustments = (): ImageAdjustments => ({
  rotation: 0,
  crop: { top: 0, right: 0, bottom: 0, left: 0 },
  mode: 'auto',
});

const abortIfNeeded = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new DOMException('Обработка отменена', 'AbortError');
};

const canvasBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) => new Promise<Blob>((resolve, reject) => {
  canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error('Браузер не смог подготовить изображение.'));
  }, type, quality);
});

const qualityWarnings = (canvas: HTMLCanvasElement): string[] => {
  const warnings: string[] = [];
  if (Math.min(canvas.width, canvas.height) < 900 || Math.max(canvas.width, canvas.height) < 1400) {
    warnings.push('Низкое разрешение — мелкий текст может читаться хуже');
  }
  const sample = document.createElement('canvas');
  const scale = Math.min(1, 480 / Math.max(canvas.width, canvas.height));
  sample.width = Math.max(1, Math.round(canvas.width * scale));
  sample.height = Math.max(1, Math.round(canvas.height * scale));
  const context = sample.getContext('2d', { willReadFrequently: true });
  if (!context) return warnings;
  context.drawImage(canvas, 0, 0, sample.width, sample.height);
  const pixels = context.getImageData(0, 0, sample.width, sample.height).data;
  const gray = new Float32Array(sample.width * sample.height);
  let light = 0;
  let dark = 0;
  let total = 0;
  for (let index = 0, pixel = 0; index < pixels.length; index += 4, pixel += 1) {
    const channel = (offset: number) => pixels[offset] ?? 0;
    const value = channel(index) * 0.299 + channel(index + 1) * 0.587 + channel(index + 2) * 0.114;
    gray[pixel] = value;
    total += value;
    if (value > 248) light += 1;
    if (value < 28) dark += 1;
  }
  const count = gray.length || 1;
  const mean = total / count;
  if (mean < 65 || dark / count > 0.42) warnings.push('Слишком темно — лучше добавить освещение');
  else if (mean > 242 && light / count > 0.6) warnings.push('Фото пересвечено — тонкие линии могут пропасть');
  if (light / count > 0.22 && mean < 215) warnings.push('Возможен блик на странице');

  let laplacianTotal = 0;
  let laplacianSquare = 0;
  let samples = 0;
  for (let y = 1; y < sample.height - 1; y += 2) {
    for (let x = 1; x < sample.width - 1; x += 2) {
      const offset = y * sample.width + x;
      const sampleAt = (offset: number) => gray[offset] ?? 0;
      const value = sampleAt(offset - 1) + sampleAt(offset + 1) + sampleAt(offset - sample.width)
        + sampleAt(offset + sample.width) - 4 * sampleAt(offset);
      laplacianTotal += value;
      laplacianSquare += value * value;
      samples += 1;
    }
  }
  const variance = samples ? laplacianSquare / samples - (laplacianTotal / samples) ** 2 : 0;
  if (variance < 55) warnings.push('Фото может быть размыто — проверьте мелкий текст');
  return warnings;
};

const outputName = (name: string, type: string) => {
  const stem = name.replace(/\.[^.]+$/, '').slice(0, 140) || 'page';
  return `${stem}.${type === 'image/png' ? 'png' : 'jpg'}`;
};

export async function prepareSubmissionPage(
  sourceFile: File,
  sourceType: SubmissionSource,
  adjustments = defaultAdjustments(),
  signal?: AbortSignal,
  clientId = createId(),
): Promise<PreparedPage> {
  abortIfNeeded(signal);
  if (sourceFile.type === 'application/pdf' || sourceFile.name.toLowerCase().endsWith('.pdf')) {
    return {
      clientId,
      sourceFile,
      file: sourceFile,
      sourceType,
      previewUrl: URL.createObjectURL(sourceFile),
      warnings: [],
      adjustments: defaultAdjustments(),
      originalBytes: sourceFile.size,
      progress: 0,
      status: 'ready',
    };
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(sourceFile, { imageOrientation: 'from-image' });
  } catch (error) {
    throw new Error(
      sourceFile.name.toLowerCase().match(/\.hei[cf]$/)
        ? 'HEIC/HEIF не удалось открыть в этом браузере. Выберите JPEG или экспортируйте фото как PDF.'
        : 'Изображение повреждено или не поддерживается браузером.',
      { cause: error },
    );
  }
  abortIfNeeded(signal);
  try {
    const crop = adjustments.crop;
    const sourceWidth = bitmap.width;
    const sourceHeight = bitmap.height;
    const sx = Math.round(sourceWidth * crop.left / 100);
    const sy = Math.round(sourceHeight * crop.top / 100);
    const croppedWidth = Math.max(1, sourceWidth - sx - Math.round(sourceWidth * crop.right / 100));
    const croppedHeight = Math.max(1, sourceHeight - sy - Math.round(sourceHeight * crop.bottom / 100));
    if (croppedWidth < sourceWidth * 0.45 || croppedHeight < sourceHeight * 0.45) {
      throw new Error('Обрезка слишком сильная. Оставьте большую часть страницы.');
    }
    const maxSide = 2800;
    const scale = Math.min(1, maxSide / Math.max(croppedWidth, croppedHeight));
    const drawnWidth = Math.max(1, Math.round(croppedWidth * scale));
    const drawnHeight = Math.max(1, Math.round(croppedHeight * scale));
    const sideways = adjustments.rotation === 90 || adjustments.rotation === 270;
    const canvas = document.createElement('canvas');
    canvas.width = sideways ? drawnHeight : drawnWidth;
    canvas.height = sideways ? drawnWidth : drawnHeight;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Обработка изображений недоступна.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(adjustments.rotation * Math.PI / 180);
    if (adjustments.mode === 'auto') context.filter = 'contrast(1.06) saturate(.94)';
    if (adjustments.mode === 'contrast') context.filter = 'grayscale(1) contrast(1.24)';
    context.drawImage(
      bitmap,
      sx,
      sy,
      croppedWidth,
      croppedHeight,
      -drawnWidth / 2,
      -drawnHeight / 2,
      drawnWidth,
      drawnHeight,
    );
    abortIfNeeded(signal);
    const keepPng = sourceFile.type === 'image/png' && sourceType === 'files' && adjustments.mode === 'original';
    const mediaType = keepPng ? 'image/png' : 'image/jpeg';
    let blob = await canvasBlob(canvas, mediaType, mediaType === 'image/jpeg' ? 0.9 : undefined);
    if (mediaType === 'image/jpeg' && blob.size > sourceFile.size * 1.05) {
      for (const quality of [0.86, 0.82]) {
        const candidate = await canvasBlob(canvas, mediaType, quality);
        blob = candidate;
        if (candidate.size <= sourceFile.size * 1.02) break;
      }
    }
    abortIfNeeded(signal);
    const file = new File([blob], outputName(sourceFile.name, mediaType), {
      type: mediaType,
      lastModified: Date.now(),
    });
    return {
      clientId,
      sourceFile,
      file,
      sourceType,
      previewUrl: URL.createObjectURL(file),
      width: canvas.width,
      height: canvas.height,
      warnings: qualityWarnings(canvas),
      adjustments,
      originalBytes: sourceFile.size,
      progress: 0,
      status: 'ready',
    };
  } finally {
    bitmap.close();
  }
}

export const releasePreparedPage = (page: PreparedPage) => URL.revokeObjectURL(page.previewUrl);
