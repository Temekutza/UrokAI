import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const shots = path.resolve('../docs/screenshots/mobile-layout');
const routes = [
  ['/#/home', 'home'],
  ['/#/materials', 'materials'],
  ['/#/tasks', 'tasks'],
  ['/#/review', 'review'],
  ['/#/classes', 'classes'],
] as const;

test.use({ viewport: { width: 390, height: 844 } });

test('teacher screens keep mobile spacing and stay inside the screen', async ({ page }) => {
  await mkdir(shots, { recursive: true });
  await page.goto('/');
  await page.getByLabel('E-mail или телефон').fill('teacher');
  await page.getByRole('textbox', { name: 'Пароль' }).fill('teacher');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('navigation', { name: 'Основные разделы' })).toBeVisible();

  for (const [route, name] of routes) {
    await page.goto(route);
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toBeVisible();
    const problems = await page.evaluate(() => {
      const width = innerWidth;
      const found: string[] = [];
      if (document.documentElement.scrollWidth > width + 1) found.push('страница шире экрана');
      const title = document.querySelector('h1');
      if (title) {
        const style = getComputedStyle(title);
        if (style.textOverflow !== 'ellipsis' && title.scrollWidth > title.clientWidth + 2) {
          found.push(`заголовок обрезан: ${title.textContent ?? ''}`);
        }
      }
      const search = document.querySelector('input[type="search"]');
      if (search) {
        const box = search.getBoundingClientRect();
        if (box.width > 0 && box.width < 200) found.push(`поиск слишком узкий: ${Math.round(box.width)}`);
      }
      const nav = document.querySelector('nav[aria-label="Основные разделы"]');
      if (!nav || getComputedStyle(nav).display === 'none') found.push('нижняя навигация скрыта');
      for (const button of document.querySelectorAll('button')) {
        const box = button.getBoundingClientRect();
        if (box.width < 8 || box.bottom < 0 || box.top > innerHeight) continue;
        if (box.left < -1 || box.right > width + 1) {
          found.push(`кнопка вылезает: ${(button.getAttribute('aria-label') || button.textContent || '').replace(/\s+/g, ' ').slice(0, 40)}`);
        }
      }
      return found;
    });
    await page.screenshot({ path: path.join(shots, `${name}.png`) });
    expect(problems, route).toEqual([]);
  }
});
