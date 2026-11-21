import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

test('upload, run real OCR and grading, localize issue and publish only after confirmation', async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  const login = await request.post('/api/auth/login', {
    data: { role: 'teacher', login: 'teacher', password: 'teacher' },
  });
  expect(login.ok()).toBeTruthy();
  const { token } = await login.json() as { token: string };
  const headers = { Authorization: `Bearer ${token}` };
  const marker = `E2E дроби ${Date.now()}`;
  const assignmentId = `e2e-${Date.now()}`;
  const assignment = await request.put(`/api/assignments/${assignmentId}`, {
    headers,
    data: {
      title: marker,
      description: 'Выполнить действия с дробями.',
      className: '5В',
      classId: 'grade-5',
      status: 'published',
      subject: 'Математика',
      criteria: [
        'В первом задании сумма 2/12 + 3/18 должна быть вычислена верно',
        'Во втором задании значение выражения должно быть вычислено верно',
        'В третьем задании дроби должны быть сокращены корректно',
      ],
    },
  });
  expect(assignment.ok()).toBeTruthy();
  const image = readFileSync(path.resolve('../frontend/public/scans/work-1.jpg'));
  const uploaded = await request.post('/api/submissions', {
    headers,
    multipart: {
      file: { name: 'work-1.jpg', mimeType: 'image/jpeg', buffer: image },
      student: 'Тестовый ученик',
      student_id: 'student-demo',
      class_name: '5В',
      assignment_id: assignmentId,
      title: marker,
      subject: 'Математика',
      criteria: JSON.stringify([
        {
          id: 'criterion-1',
          label: 'В первом задании сумма 2/12 + 3/18 должна быть вычислена верно',
          result: 'teacher',
        },
        {
          id: 'criterion-2',
          label: 'Во втором задании значение выражения должно быть вычислено верно',
          result: 'teacher',
        },
        {
          id: 'criterion-3',
          label: 'В третьем задании дроби должны быть сокращены корректно',
          result: 'teacher',
        },
      ]),
    },
  });
  expect(uploaded.ok()).toBeTruthy();
  const submission = await uploaded.json() as { id: string };

  await page.goto('/');
  await page.getByLabel('E-mail или телефон').fill('teacher');
  await page.getByRole('textbox', { name: 'Пароль' }).fill('teacher');
  await page.getByRole('button', { name: 'Войти' }).click();
  await page.goto('/#/review');
  await expect(page.getByText(marker).first()).toBeVisible();

  const reviewResponse = page.waitForResponse(
    (response) => response.url().endsWith(`/api/submissions/${submission.id}/check`)
      && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Проверить с ИИ' }).click();
  const review = await reviewResponse;
  expect(review.status()).toBe(200);
  const checked = await review.json() as {
    processingStatus: string;
    recognition: { transcription: string };
    reviewIssues: unknown[];
  };
  expect(checked.processingStatus).toBe('DRAFT_READY');
  expect(checked.recognition.transcription).toContain('2/12 + 3/18 = 5/36 = 5/30');
  expect(checked.reviewIssues.length).toBeGreaterThan(0);
  await expect(page.getByText(/Сервис распознавания временно недоступен/)).toHaveCount(0);
  await expect(page.getByText(/Загрузите более качественное фото/)).toHaveCount(0);
  await expect(page.getByText(/Неверное сложение дробей/).first()).toBeVisible();
  await expect(page.getByText(/использован резервный OCR/).first()).toBeVisible();

  await page.reload();
  await expect(page.getByText(marker).first()).toBeVisible();
  const annotationsSwitch = page.getByRole('switch', { name: 'Пометки на скане' });
  if (!(await annotationsSwitch.isChecked())) await annotationsSwitch.check();
  const annotation = page.getByRole('button', { name: /Фрагмент 1/ });
  await expect(annotation).toBeVisible();
  const before = await annotation.boundingBox();
  expect(before).not.toBeNull();
  await page.getByRole('combobox', { name: 'Масштаб скана' }).click();
  await page.getByRole('option', { name: '200%' }).click();
  const after = await annotation.boundingBox();
  expect(after).not.toBeNull();
  expect(after!.width).toBeGreaterThan(before!.width * 1.7);

  const evidence = path.resolve('../docs/reports/visual-evidence/grading-e2e.png');
  mkdirSync(path.dirname(evidence), { recursive: true });
  await page.screenshot({ path: evidence, fullPage: true });

  await page.getByPlaceholder('Добавьте комментарий').fill(
    'Проверь общий знаменатель в первом задании и сократи итоговую дробь.',
  );
  const autoAdvance = page.getByRole('switch', { name: 'Автопереход к следующей' });
  if (await autoAdvance.isChecked()) await autoAdvance.uncheck();
  await page.getByRole('group', { name: 'Итоговая оценка' }).getByRole('button', { name: '4' }).click();
  const publishResponse = page.waitForResponse(
    (response) => response.url().endsWith(`/api/submissions/${submission.id}`)
      && response.request().method() === 'PATCH',
  );
  await page.getByRole('button', { name: /Подтвердить оценку/ }).click();
  expect((await publishResponse).status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Оценка выставлена' })).toBeVisible();
  await expect(page.getByText('Оценка 4', { exact: true })).toBeVisible();

  const grades = await request.get('/api/grades', { headers });
  const items = (await grades.json() as { items: { id: string; grade: number }[] }).items;
  expect(items.find(({ id }) => id === submission.id)?.grade).toBe(4);
});
