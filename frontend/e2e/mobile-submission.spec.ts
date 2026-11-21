import { expect, request as requestFactory, test, type APIRequestContext, type Page } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const screenshots = path.resolve('../docs/screenshots/student-submission');
const runSuffix = Date.now().toString(36);
const primaryAssignmentId = `mobile-e2e-${runSuffix}`;
const networkAssignmentId = `mobile-network-e2e-${runSuffix}`;
const cameraAssignmentId = `mobile-camera-e2e-${runSuffix}`;
const historyAssignmentId = `mobile-history-e2e-${runSuffix}`;
const primaryTitle = `Мобильная сдача E2E ${runSuffix}`;
const networkTitle = `Повтор загрузки E2E ${runSuffix}`;
const cameraTitle = `Камера fallback E2E ${runSuffix}`;
const historyTitle = `История попыток E2E ${runSuffix}`;
const scans = [
  path.resolve('public/scans/work-1.jpg'),
  path.resolve('public/scans/work-2.jpg'),
];

async function token(request: APIRequestContext, role: 'teacher' | 'student', login: string, password: string) {
  const response = await request.post('/api/auth/login', { data: { role, login, password } });
  expect(response.ok()).toBeTruthy();
  return (await response.json() as { token: string }).token;
}

async function assignment(request: APIRequestContext, teacherToken: string, id: string, title: string) {
  const response = await request.put(`/api/assignments/${id}`, {
    headers: { Authorization: `Bearer ${teacherToken}` },
    data: {
      id,
      title,
      description: 'Сфотографируйте решение и отправьте страницы по порядку.',
      className: '5В',
      classId: 'grade-5',
      dueDate: '2026-12-20',
      subject: 'Математика',
      type: 'homework',
      level: 'basic',
      status: 'published',
      criteria: ['Решение читается', 'Показан ход решения'],
      items: ['Решите примеры на листе'],
      teacherId: 'teacher-demo',
    },
  });
  expect(response.ok()).toBeTruthy();
}

async function seedSubmission(
  api: APIRequestContext,
  studentToken: string,
  assignmentId: string,
  key: string,
  fileName: string,
  comment: string,
) {
  const created = await api.post('/api/submissions/drafts', {
    headers: { Authorization: `Bearer ${studentToken}`, 'Idempotency-Key': key },
    data: { assignmentId, comment },
  });
  expect(created.ok()).toBeTruthy();
  const submissionId = (await created.json() as { id: string }).id;
  const uploaded = await api.post(`/api/submissions/${submissionId}/attachments`, {
    headers: { Authorization: `Bearer ${studentToken}`, 'Idempotency-Key': `${key}-page` },
    multipart: {
      file: { name: fileName, mimeType: 'image/jpeg', buffer: await readFile(scans[0]) },
      client_id: `${key}-page`,
      page_order: '1',
      source_type: 'gallery',
      quality_warnings: '[]',
      transform: '{}',
    },
  });
  expect(uploaded.ok()).toBeTruthy();
  const fileId = (await uploaded.json() as { id: number }).id;
  const ordered = await api.patch(`/api/submissions/${submissionId}/draft`, {
    headers: { Authorization: `Bearer ${studentToken}` },
    data: { comment, orderedFileIds: [fileId] },
  });
  expect(ordered.ok()).toBeTruthy();
  const finalized = await api.post(`/api/submissions/${submissionId}/finalize`, {
    headers: { Authorization: `Bearer ${studentToken}` },
  });
  expect(finalized.ok()).toBeTruthy();
  return submissionId;
}

async function loginStudent(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Ученик' }).click();
  await page.getByPlaceholder('Введите e-mail или телефон').fill('student');
  await page.getByPlaceholder('Введите пароль').fill('student');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('button', { name: 'Задания' }).filter({ visible: true }).first()).toBeVisible();
}

async function openAssignment(page: Page, title: string) {
  await page.getByRole('button', { name: 'Задания' }).filter({ visible: true }).first().click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(`Открыть «${title}`) }).click();
  await page.getByRole('button', { name: 'Сдать работу' }).click();
}

test.beforeAll(async () => {
  await mkdir(screenshots, { recursive: true });
  const api = await requestFactory.newContext({ baseURL: 'http://127.0.0.1:8080' });
  try {
    const teacher = await token(api, 'teacher', 'teacher', 'teacher');
    await assignment(api, teacher, primaryAssignmentId, primaryTitle);
    await assignment(api, teacher, networkAssignmentId, networkTitle);
    await assignment(api, teacher, cameraAssignmentId, cameraTitle);
    await assignment(api, teacher, historyAssignmentId, historyTitle);
  } finally {
    await api.dispose();
  }
});

test('camera, editing, multipage upload and teacher access', async ({ page, request, context }) => {
  await page.addInitScript(() => {
    const media = navigator.mediaDevices;
    if (!media?.getUserMedia) return;
    const original = media.getUserMedia.bind(media);
    (window as unknown as { __stoppedTracks: number }).__stoppedTracks = 0;
    media.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      for (const track of stream.getTracks()) {
        const stop = track.stop.bind(track);
        track.stop = () => {
          (window as unknown as { __stoppedTracks: number }).__stoppedTracks += 1;
          stop();
        };
      }
      return stream;
    };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await context.grantPermissions(['camera'], { origin: 'http://127.0.0.1:8080' });
  await loginStudent(page);
  await openAssignment(page, primaryTitle);

  await expect(page.getByRole('dialog', { name: /Как добавить работу/ })).toBeVisible();
  await page.screenshot({ path: path.join(screenshots, '01-source-menu-mobile.png'), fullPage: true });
  await page.getByRole('button', { name: /Сфотографировать/ }).click();
  await expect(page.getByRole('dialog', { name: 'Сфотографировать работу' })).toBeVisible();
  await page.screenshot({ path: path.join(screenshots, '02-camera-overlay.png') });
  await page.getByRole('button', { name: 'Закрыть камеру' }).click();
  await expect.poll(() => page.evaluate(() => (
    (window as unknown as { __stoppedTracks?: number }).__stoppedTracks ?? 0
  ))).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Добавить работу' }).click();
  const gallery = page.locator('input[type="file"][accept="image/*"][multiple]').first();
  await gallery.setInputFiles(scans);
  await expect(page.getByRole('dialog', { name: 'Проверить страницу' })).toBeVisible();
  await page.screenshot({ path: path.join(screenshots, '03-page-preview.png') });
  await page.getByRole('button', { name: 'Повернуть 90°' }).click();
  await page.getByLabel(/Сверху/).fill('4');
  await page.getByLabel(/Слева/).fill('3');
  await page.screenshot({ path: path.join(screenshots, '04-crop-rotate.png') });
  await page.getByRole('button', { name: 'Подтвердить страницу' }).click();
  await expect(page.getByRole('dialog', { name: 'Проверить страницу' })).toBeVisible();
  await page.getByRole('button', { name: 'Подтвердить страницу' }).click();
  await expect(page.getByRole('list', { name: 'Страницы работы' })).toBeVisible();
  await page.screenshot({ path: path.join(screenshots, '05-multipage-ready.png'), fullPage: true });

  await page.route('**/api/submissions/*/attachments', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  await page.getByRole('button', { name: 'Отправить' }).click();
  await expect(page.getByText(/Загрузка —/).first()).toBeVisible();
  await page.screenshot({ path: path.join(screenshots, '06-upload-progress.png'), fullPage: true });
  await expect(page.getByText('Работа отправлена учителю и появится в очереди проверки.')).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: path.join(screenshots, '07-server-confirmed.png'), fullPage: true });

  const teacher = await token(request, 'teacher', 'teacher', 'teacher');
  const listed = await request.get('/api/submissions', { headers: { Authorization: `Bearer ${teacher}` } });
  expect(listed.ok()).toBeTruthy();
  const works = (await listed.json() as {
    items: {
      assignmentId: string;
      files: {
        id: number;
        name: string;
        size: number;
        pageOrder: number;
        width?: number;
        height?: number;
        qualityWarnings?: string[];
        transform?: { sourceBytes?: number; uploadedBytes?: number };
      }[];
    }[];
  }).items;
  const work = works.find((item) => item.assignmentId === primaryAssignmentId);
  expect(work?.files).toHaveLength(2);
  expect(work?.files.map((file) => file.pageOrder)).toEqual([1, 2]);
  for (const file of work?.files ?? []) {
    const opened = await request.get(`/api/files/${file.id}`, { headers: { Authorization: `Bearer ${teacher}` } });
    expect(opened.ok()).toBeTruthy();
  }
  await writeFile(
    path.resolve('../docs/reports/submission-image-benchmark.json'),
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      pipeline: 'browser canvas, max side 2800px, adaptive JPEG quality 0.82–0.90',
      samples: (work?.files ?? []).map((file) => {
        const sourceBytes = file.transform?.sourceBytes ?? file.size;
        return {
          name: file.name,
          sourceBytes,
          uploadedBytes: file.size,
          reductionPercent: Math.round((1 - file.size / sourceBytes) * 1000) / 10,
          width: file.width,
          height: file.height,
          qualityWarnings: file.qualityWarnings ?? [],
        };
      }),
      ocrCompared: false,
      note: 'OCR quality was not invented: this run validates upload geometry and visible demo scans only.',
    }, null, 2) + '\n',
    'utf8',
  );

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: path.join(screenshots, '09-desktop-submitted.png'), fullPage: true });
});

test('failed page upload is not submitted and retries only unfinished page', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await loginStudent(page);
  await openAssignment(page, networkTitle);
  const gallery = page.locator('input[type="file"][accept="image/*"][multiple]').first();
  await gallery.setInputFiles(scans[0]);
  await page.getByRole('button', { name: 'Подтвердить страницу' }).click();

  let fail = true;
  await page.route('**/api/submissions/*/attachments', async (route) => {
    if (fail) {
      fail = false;
      await route.abort('internetdisconnected');
    } else {
      await route.continue();
    }
  });
  await page.getByRole('button', { name: 'Отправить' }).click();
  await expect(page.getByText(/Сеть недоступна/).first()).toBeVisible();
  await expect(page.getByText('Работа отправлена учителю и появится в очереди проверки.')).toHaveCount(0);
  await page.screenshot({ path: path.join(screenshots, '08-network-error.png'), fullPage: true });
  await page.getByRole('button', { name: 'Повторить' }).click();
  await expect(page.getByText('Работа отправлена учителю и появится в очереди проверки.')).toBeVisible({ timeout: 30_000 });
});

test('denied camera permission falls back to the system file capture', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true,
      value: async () => {
        throw new DOMException('Permission denied', 'NotAllowedError');
      },
    });
  });
  await page.setViewportSize({ width: 375, height: 812 });
  await loginStudent(page);
  await openAssignment(page, cameraTitle);
  await page.getByRole('button', { name: /Сфотографировать/ }).click();
  await expect(page.getByText(/Доступ к камере запрещён/)).toBeVisible();
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Открыть системную камеру' }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles(scans[0]);
  await expect(page.getByRole('dialog', { name: 'Проверить страницу' })).toBeVisible();
});

test('latest attempt and server attachments survive reload', async ({ page }) => {
  const api = await requestFactory.newContext({ baseURL: 'http://127.0.0.1:8080' });
  try {
    const studentToken = await token(api, 'student', 'student', 'student');
    const teacherToken = await token(api, 'teacher', 'teacher', 'teacher');
    const first = await seedSubmission(
      api,
      studentToken,
      historyAssignmentId,
      `${runSuffix}-history-first`,
      'first-page.jpg',
      'Первая попытка',
    );
    const returned = await api.patch(`/api/submissions/${first}`, {
      headers: { Authorization: `Bearer ${teacherToken}` },
      data: { status: 'recheck', comment: 'Исправьте вторую строку' },
    });
    expect(returned.ok()).toBeTruthy();
    await seedSubmission(
      api,
      studentToken,
      historyAssignmentId,
      `${runSuffix}-history-second`,
      'second-page.jpg',
      'Исправленная попытка',
    );
  } finally {
    await api.dispose();
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await loginStudent(page);
  await page.getByRole('button', { name: 'Задания' }).filter({ visible: true }).first().click();
  await page.getByRole('button', { name: new RegExp(`Открыть «${historyTitle}`) }).click();
  await expect(page.getByText('Попытка 2')).toBeVisible();
  const newest = page.getByText('Попытка 2').locator('../..');
  await expect(newest).toContainText('Исправленная попытка');
  await expect(newest.getByRole('link', { name: 'Скачать second-page.jpg' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Сдать исправленную работу|Сдать работу/ })).toHaveCount(0);
});

for (const width of [320, 360, 375, 390, 430, 768, 1440]) {
  test(`assignment list has no horizontal overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
    await loginStudent(page);
    await page.getByRole('button', { name: 'Задания' }).filter({ visible: true }).first().click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBeFalsy();
  });
}
