import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const app = process.env.UROKAI_TEST_URL ?? 'http://localhost:8080/';
const chrome = process.env.UROKAI_CHROME_URL ?? 'http://localhost:9237';
const output = process.env.UROKAI_TEST_SCREENS;
function zipFixture(entries) {
  const files = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const filename = Buffer.from(name);
    const bytes = Buffer.from(content);
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    crc = (crc ^ 0xffffffff) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(bytes.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(filename.length, 26);
    const index = Buffer.alloc(46);
    index.writeUInt32LE(0x02014b50, 0);
    index.writeUInt16LE(20, 4);
    index.writeUInt16LE(20, 6);
    index.writeUInt32LE(crc, 16);
    index.writeUInt32LE(bytes.length, 20);
    index.writeUInt32LE(bytes.length, 24);
    index.writeUInt16LE(filename.length, 28);
    index.writeUInt32LE(offset, 42);
    files.push(local, filename, bytes);
    central.push(index, filename);
    offset += local.length + filename.length + bytes.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, directory, end]).toString('base64');
}

const officeFixtures = [
  ['Исходник проверки.docx', zipFixture([['word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>']])],
  ['Презентация проверки.pptx', zipFixture([['ppt/presentation.xml', '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>']])],
];
const version = await (await fetch(chrome + '/json/version')).json();
const socket = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
const responses = new Map();
const exceptions = [];
let sequence = 0;
socket.onmessage = ({ data }) => {
  const reply = JSON.parse(data);
  if (reply.method === 'Runtime.exceptionThrown') exceptions.push(reply.params.exceptionDetails.text);
  if (reply.id) { responses.get(reply.id)?.(reply); responses.delete(reply.id); }
};
async function send(method, params = {}, sessionId) {
  const id = ++sequence;
  const reply = await new Promise((resolve) => {
    responses.set(id, resolve);
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  if (reply.error) throw new Error(reply.error.message);
  return reply.result;
}

const { browserContextId } = await send('Target.createBrowserContext');
try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  async function run(fn, ...args) {
    const response = await call('Runtime.evaluate', {
      expression: '(' + fn + ')(...' + JSON.stringify(args) + ')', returnByValue: true, awaitPromise: true,
    });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? response.exceptionDetails.text);
    return response.result.value;
  }
  async function wait(fn, ...args) {
    for (let i = 0; i < 64; i++) {
      const result = await run(fn, ...args);
      if (result) return result;
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    throw new Error('Condition did not settle: ' + fn);
  }
  const resize = (width, height, deviceScaleFactor = 1) => call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile: false });
  const go = (page) => call('Page.navigate', { url: new URL('#/' + page, app).href });
  const ready = () => wait(() => !!document.querySelector('#materials-files'));
  const reload = async () => {
    const origin = await run(() => performance.timeOrigin);
    await call('Page.reload');
    await wait((previous) => performance.timeOrigin !== previous && document.readyState !== 'loading', origin);
    await ready();
  };
  const dialog = () => wait(() => !!document.querySelector('dialog[open]'));
  const closed = () => wait(() => !document.querySelector('dialog[open]'));
  const click = (label, scope = 'body') => run((label, scope) => {
    const element = [...document.querySelector(scope).querySelectorAll('button')].find((button) =>
      button.textContent.trim() === label || button.getAttribute('aria-label') === label);
    if (!element) throw new Error('Button unavailable: ' + label);
    element.click();
  }, label, scope);
  const openRow = (title) => run((title) => {
    const target = document.querySelector('button[title=' + CSS.escape(title) + ']');
    if (!target) throw new Error('Row unavailable: ' + title);
    target.click();
  }, title);
  const text = (selector, value) => run((selector, value) => {
    const input = document.querySelector(selector);
    const prototype = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, selector, value);
  const choose = (label, value, scope = 'main') => run((label, value, scope) => {
    const wrapper = [...document.querySelector(scope).querySelectorAll('label')].find((element) =>
      element.querySelector('select') && element.firstChild?.textContent?.trim() === label);
    if (!wrapper) throw new Error('Select unavailable: ' + label);
    const select = wrapper.querySelector('select');
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return select.value;
  }, label, value, scope);
  const key = async (key, n, text = '') => {
    const event = { key, code: key, windowsVirtualKeyCode: n, nativeVirtualKeyCode: n };
    await call('Input.dispatchKeyEvent', { type: 'keyDown', ...event, text, unmodifiedText: text });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  };
  const screenshot = async (name) => {
    if (!output) return;
    await mkdir(output, { recursive: true });
    const { data } = await call('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    await writeFile(join(output, name + '.jpg'), Buffer.from(data, 'base64'));
  };
  const verifyWidth = () => run(() => document.documentElement.scrollWidth - document.querySelector('[data-page]').clientWidth);
  const fixture = 'Урок аудита.pdf';
  const renamed = 'Реки — материал проверки';
  const source = 'Презентация «Времена года»';
  const question = 'Почему меняются времена года на Земле?';
  const revision = 'Назовите причину смены времён года.';

  await call('Runtime.enable');
  await go('home');
  await wait(() => !!document.querySelector('#classes-heading'));
  const routes = ['home', 'materials', 'tasks', 'review', 'classes', 'documents', 'assistant', 'settings'];
  for (const [width, height] of [[1536, 1024], [1366, 768], [800, 680], [390, 844]]) {
    await resize(width, height);
    let baseline;
    for (const route of routes) {
      await go(route);
      await wait((page) => document.querySelector('[data-page]')?.getAttribute('data-page') === page
        && [...document.querySelectorAll('main h1')].some((heading) => heading.getClientRects().length > 0), route);
      const shape = await run(() => {
        const sidebar = document.querySelector('aside');
        const tools = document.querySelector('[aria-label="Действия кабинета"]');
        const notifications = document.querySelectorAll('button[aria-label^="Уведомления"][aria-expanded]');
        const profiles = document.querySelectorAll('button[aria-label^="Профиль"]');
        const rect = (element) => {
          const { x, y, width, height } = element.getBoundingClientRect();
          return [x, y, width, height].map((value) => Math.round(value * 10) / 10);
        };
        const anchors = [sidebar, notifications[0], profiles[0]];
        window.shellAuditAnchors ??= anchors;
        return {
          sameElements: anchors.every((element, index) => element === window.shellAuditAnchors[index]),
          bellCount: notifications.length,
          profileCount: profiles.length,
          search: Boolean(tools.querySelector('[aria-label="Поиск"]')),
          hit: [notifications[0], profiles[0]].every((element) => {
            const { x, y, width, height } = element.getBoundingClientRect();
            return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
          }),
          coordinates: anchors.map(rect),
        };
      });
      assert.equal(shape.bellCount, 1, route);
      assert.equal(shape.profileCount, 1, route);
      assert.equal(shape.sameElements, true, route);
      assert.equal(shape.search, route !== 'home', route);
      assert.equal(shape.hit, true, route);
      baseline ??= shape.coordinates;
      assert.deepEqual(shape.coordinates, baseline, width + ' ' + route);
      if (width >= 1366) assert.equal(await verifyWidth(), 0, width + ' ' + route);
    }
  }
  await run(() => document.querySelector('button[aria-label^="Уведомления"]').click());
  await wait(() => document.querySelector('button[aria-label^="Уведомления"]').getAttribute('aria-expanded') === 'true');
  assert.ok(await run(() => {
    const bell = document.querySelector('button[aria-label^="Уведомления"]');
    const panel = document.getElementById(bell.getAttribute('aria-controls')).getBoundingClientRect();
    return panel.top >= bell.getBoundingClientRect().bottom && panel.left >= 0 && panel.right <= innerWidth;
  }));
  await go('materials');
  await ready();
  assert.equal(await run(() => document.querySelector('button[aria-label^="Уведомления"]').getAttribute('aria-expanded')), 'false');
  await click('Профиль Марины');
  await wait(() => document.querySelector('dialog h2')?.textContent === 'Профиль');
  await key('Escape', 27);
  await closed();
  console.log('Оболочка: один сайдбар, один профиль и один колокольчик на восьми маршрутах при четырёх размерах.');
  await resize(1536, 1024);
  await go('home');
  await wait(() => !!document.querySelector('#classes-heading'));
  assert.equal(await verifyWidth(), 0);
  await go('materials');
  await ready();
  await screenshot('materials-1536');
  await resize(1646, 956);
  await screenshot('materials-reference');
  await resize(1366, 768);
  await screenshot('materials-1366');
  assert.equal(await verifyWidth(), 0);
  const visibleRows = await run(() => [...document.querySelectorAll('tbody tr')].filter((row) => row.getBoundingClientRect().bottom <= innerHeight).length);
  assert.ok(visibleRows >= 4);
  assert.equal(await run(() => document.querySelectorAll('tbody tr').length), 8);
  await run(() => window.scrollTo(0, 120));
  await wait(() => window.scrollY > 0);
  assert.equal(await run(() => document.querySelector('aside').getBoundingClientRect().top), 0);
  await run(() => window.scrollTo(0, 0));
  await click('Страница 2');
  assert.equal(await run(() => document.querySelector('nav[aria-label="Страницы материалов"] [aria-current]').textContent), '2');
  await click('Страница 1');

  await click('Загрузить файл');
  await dialog();
  await run((filename, office) => {
    const transfer = new DataTransfer();
    const header = '%PDF-1.4\n';
    const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>'];
    let content = header;
    const offsets = objects.map((object, index) => {
      const offset = content.length;
      content += (index + 1) + ' 0 obj\n' + object + '\nendobj\n';
      return offset;
    });
    const trailer = content.length;
    content += 'xref\n0 4\n0000000000 65535 f \n' + offsets.map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n').join('')
      + 'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n' + trailer + '\n%%EOF\n';
    transfer.items.add(new File([content], filename, { type: 'application/pdf' }));
    for (const [name, encoded] of office) transfer.items.add(new File([Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))], name));
    transfer.items.add(new File(['bad file'], 'incorrect.docx'));
    transfer.items.add(new File([], 'empty.pptx'));
    const input = document.querySelector('dialog input[type=file]');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, fixture, officeFixtures);
  await wait(() => document.querySelectorAll('dialog [role=alert]').length === 2);
  await screenshot('upload-validation');
  await click('Сохранить в библиотеку · 3', 'dialog');
  await closed();
  await text('main input[type=search]', 'УРОК АУДИТА');
  assert.equal(await run(() => document.querySelectorAll('tbody tr').length), 1);
  await openRow(fixture);
  await wait(() => !!document.querySelector('dialog object[type="application/pdf"]'));
  await key('Escape', 27);
  await closed();
  await click('Очистить поиск');

  await click('Управление папками');
  await dialog();
  await click('Создать папку', 'dialog');
  await text('dialog input[name=name]', 'Материалы аудита');
  await click('Создать папку', 'dialog');
  await closed();
  await wait(() => document.querySelector('#materials-files').textContent === 'Материалы аудита');
  const folder = await run(() => [...document.querySelectorAll('main select option')].find((option) => option.textContent === 'Материалы аудита').value);
  await choose('Папка', '');
  await click('Действия для ' + fixture);
  await dialog();
  await click('Переместить в папку', 'dialog');
  assert.equal(await choose('Папка', folder, 'dialog'), folder);
  await click('Переместить', 'dialog');
  await closed();
  await choose('Папка', folder);
  await openRow(fixture);
  await dialog();
  await key('Escape', 27);
  await closed();

  await choose('Папка', '');
  await choose('Класс', '7Б');
  assert.ok(await run(() => [...document.querySelectorAll('tbody tr')].every((row) => row.textContent.includes('7Б'))));
  assert.equal(await run(() => document.querySelectorAll('main select optgroup').length), 0);
  await choose('Класс', '');
  await click('Действия для ' + fixture);
  await dialog();
  await click('Переименовать', 'dialog');
  await text('dialog input[name=name]', renamed);
  await click('Сохранить', 'dialog');
  await wait((name) => document.querySelector('dialog h2')?.textContent === name, renamed);
  await reload();
  const stored = await run(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('urokai-materials', 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const data = await new Promise((resolve, reject) => {
      const request = database.transaction('catalog').objectStore('catalog').get('main');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return data.items.filter((item) => item.file).map((item) => [item.file.name, item.file instanceof File, item.file.size]);
  });
  for (const [name, encoded] of officeFixtures) assert.ok(stored.some(([filename, file, bytes]) => filename === name && file && bytes === Buffer.from(encoded, 'base64').length));
  await text('main input[type=search]', renamed);
  await openRow(renamed);
  await wait(() => !!document.querySelector('dialog object[type="application/pdf"]'));
  await key('Escape', 27);
  await closed();
  await click('Очистить поиск');

  await click('Действия для ' + renamed);
  await dialog();
  await click('Создать копию', 'dialog');
  await closed();
  assert.ok(await run((name) => [...document.querySelectorAll('tbody button[title]')].some((button) => button.title === name), renamed + ' — копия'));
  await click('Действия для ' + renamed + ' — копия');
  await dialog();
  await click('Удалить', 'dialog');
  await wait((name) => document.querySelector('dialog li')?.textContent === name, renamed + ' — копия');
  await click('Удалить', 'dialog');
  await closed();
  await wait(() => document.querySelector('[class*="feedback"] [role=status]')?.textContent.includes('удалены'));
  await click('Отменить');
  await wait((name) => [...document.querySelectorAll('tbody button[title]')].some((button) => button.title === name), renamed + ' — копия');
  await run(() => document.querySelector('tbody input[type=checkbox]').click());
  await choose('Папка', 'geography');
  assert.equal(await run(() => document.querySelectorAll('tbody input:checked').length), 0);
  await choose('Папка', '');
  await click('Управление папками');
  await dialog();
  await click('Переименовать папку Материалы аудита', 'dialog');
  await text('dialog input[name=name]', 'Архив аудита');
  await click('Сохранить', 'dialog');
  await closed();
  await click('Управление папками');
  await dialog();
  await click('Удалить папку Архив аудита', 'dialog');
  await click('Удалить', 'dialog');
  await closed();
  await choose('Папка', '-');
  await text('main input[type=search]', renamed);
  assert.equal(await run(() => document.querySelectorAll('tbody tr').length), 2);
  await click('Очистить поиск');
  await choose('Папка', '');

  await run((title) => [...document.querySelectorAll('tbody tr')].find((row) => row.querySelector('button[title]')?.title === title)
    .querySelector('button[class*="__adapt"]').focus(), source);
  await key('Enter', 13, '\r');
  await wait(() => document.querySelector('dialog h2')?.textContent === 'Что хотите подготовить?');
  await screenshot('create-from-source');
  await click('Тест', 'dialog');
  await choose('Количество вопросов', '8', 'dialog');
  await click('Создать тест', 'dialog');
  await wait(() => document.querySelectorAll('dialog fieldset textarea').length === 16);
  await text('dialog textarea', question);
  await key('Escape', 27);
  await wait(() => document.querySelector('dialog h2')?.textContent === 'Закрыть редактор?');
  assert.equal(await run(() => document.activeElement.textContent), 'Продолжить работу');
  await click('Продолжить работу', 'dialog');
  assert.equal(await run(() => document.querySelector('dialog textarea').value), question);
  await screenshot('editable-test');
  await click('Сохранить в библиотеку', 'dialog');
  await wait(() => document.querySelector('dialog h2')?.textContent.startsWith('Тест ·'));
  assert.ok(await run((line) => document.querySelector('dialog ol').textContent.includes(line), question));
  const generated = await run(() => document.querySelector('dialog h2').textContent);
  await click('Редактировать', 'dialog');
  await text('dialog textarea', revision);
  await click('Сохранить', 'dialog');
  await wait((line) => document.querySelector('dialog ol')?.textContent.includes(line), revision);
  await key('Escape', 27);
  await closed();
  await reload();
  await openRow(generated);
  await wait((line) => document.querySelector('dialog ol')?.textContent.includes(line), revision);
  await click('Использовать в задании', 'dialog');
  await wait(() => location.hash === '#/tasks' && document.querySelector('dialog h2')?.textContent === 'Новое задание');
  assert.ok(await run((line) => document.querySelector('dialog').textContent.includes(line), revision));
  await key('Escape', 27);
  await closed();
  await go('materials');
  await ready();
  await click('Создать материал');
  await wait(() => document.querySelector('dialog h2')?.textContent === 'Что хотите создать?');
  await click('Рабочий лист', 'dialog');
  await text('dialog input', 'Устройство реки');
  await click('Создать рабочий лист', 'dialog');
  await wait(() => document.querySelector('dialog h2')?.textContent === 'Проверьте материал');
  await click('Сохранить в библиотеку', 'dialog');
  await wait(() => document.querySelector('dialog[open] h2')?.textContent.includes('Устройство реки'));
  await key('Escape', 27);
  await closed();

  await click('Классы', 'aside');
  await wait(() => !!document.querySelector('select[aria-label="Выбрать класс"]'));
  await run(() => {
    const select = document.querySelector('select[aria-label="Выбрать класс"]');
    select.value = '7b';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await run(() => [...document.querySelectorAll('main button')].find((button) => /^Тесты\s*\d/u.test(button.textContent.trim())).click());
  await ready();
  assert.ok(await run(() => [...document.querySelectorAll('tbody button[title]')].some((button) => button.title === 'Тест «Климат и погода»')));
  await choose('Класс', '');
  await choose('Тип материала', '');

  for (const [width, height, scale] of [[683, 384, 2], [390, 844, 1], [320, 640, 1]]) {
    await resize(width, height, scale);
    assert.equal(await verifyWidth(), 0, 'Horizontal overflow at ' + width);
  }
  await screenshot('materials-320');
  await run(() => document.querySelector('aside button[aria-expanded]').focus());
  await key('Enter', 13, '\r');
  assert.equal(await run(() => document.querySelector('aside button[aria-expanded]').getAttribute('aria-expanded')), 'true');
  await key('Enter', 13, '\r');

  await go('review');
  await wait(() => document.querySelector('#criteria-title') && document.querySelector('img[alt="Скан ученической работы"]')?.naturalWidth);
  for (const [width, height] of [[1536, 1024], [1366, 768], [390, 844]]) {
    await resize(width, height);
    assert.equal(await verifyWidth(), 0, 'Review overflow at ' + width);
    assert.equal(await run(() => document.querySelectorAll('#criteria-title + ul > li').length), 3);
    assert.equal(await run(() => document.querySelectorAll('[data-annotation]').length), 3);
    assert.equal(await run(() => !!document.getElementById('extra-fragments-title')), false);
    await screenshot('review-' + width);
    if (width === 390) {
      await run(async () => {
        document.getElementById('criteria-title').scrollIntoView({ behavior: 'instant' });
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      assert.ok(await run(() => {
        const title = document.getElementById('criteria-title');
        const rect = title.getBoundingClientRect();
        return title.contains(document.elementFromPoint(rect.left + 10, rect.top + 10));
      }));
      await screenshot('review-390-criteria');
    }
  }
  await resize(1366, 768);
  await run(() => window.scrollTo(0, 0));
  await run(() => document.querySelector('input[role="switch"]').click());
  await wait(() => !document.querySelector('[aria-label^="Фрагмент 2."]'));
  await run(() => document.querySelector('[data-annotation="a2"]').click());
  await wait(() => !!document.querySelector('[aria-label^="Фрагмент 2."][aria-pressed="true"]'));
  await run(() => document.querySelector('[aria-label^="Фрагмент 1."]').click());
  await wait(() => document.activeElement.matches('[data-annotation="a1"]'));
  await click('Зачтён', '#criteria-title + ul > li:first-child');
  await wait(() => !!document.querySelector('[aria-label^="Фрагмент 1."][data-status="reviewed"]'));
  await click('Не зачтён', '#criteria-title + ul > li:first-child');
  await wait(() => document.querySelector('#criteria-title + ul > li:first-child [aria-pressed="true"]').textContent === 'Не зачтён');

  const confirmGrade = () => run(() => document.querySelector('[aria-keyshortcuts="Enter"]').click());
  const workId = () => run(() => document.querySelector('select[aria-label="Работа ученика"]').value);
  const firstWork = await workId();
  await confirmGrade();
  await wait(() => document.querySelector('#review-grade-error') && document.activeElement.matches('[data-grade-choice]'));
  await key('4', 52, '4');
  await wait(() => !!document.querySelector('[data-grade-choice][value="4"][aria-pressed="true"]'));
  assert.equal(await workId(), firstWork);
  await click('Сохранить черновик');
  await wait(() => document.querySelector('select[aria-label="Работа ученика"] option:checked').textContent.endsWith('черновик'));
  await confirmGrade();
  assert.notEqual(await workId(), firstWork);
  await wait(() => [...document.querySelectorAll('[role="status"]')].some(({ textContent }) => textContent === 'Итоговая оценка сохранена'));
  await click('Отменить');
  assert.equal(await workId(), firstWork);
  await wait(() => document.querySelector('select[aria-label="Работа ученика"] option:checked').textContent.endsWith('черновик')
    && !!document.querySelector('[data-annotation="a1"][data-status="reviewed"]'));

  await click('Демо: поступление работы');
  await dialog();
  await choose('Класс', '5a', 'dialog');
  await choose('Задание', 'speech', 'dialog');
  const student = await run(() => document.querySelector('dialog select[name="student"] option:nth-child(2)').value);
  await choose('Ученик', student, 'dialog');
  await text('dialog textarea[name="answer"]', 'Имя существительное обозначает предмет.');
  await click('Сдать работу', 'dialog');
  await closed();
  await wait(() => !!document.querySelector('[aria-label="Текст работы"]'));
  assert.ok(await run(() => !!document.querySelector('#criteria-title + ul > li')));
  assert.equal(await run(() => document.querySelectorAll('[data-annotation]').length), 0);
  assert.equal(await run(() => !!document.getElementById('review-verdict-title')), true);

  assert.deepEqual(exceptions, []);
  console.log('Материалы: загрузка, папки, фильтры, копирование, удаление и отмена, IndexedDB, редактирование, задание, клавиатура и размеры прошли.');
  console.log('Проверка: связанные пометки, решения по критериям, черновик, подтверждение оценки, автопереход и отмена прошли.');
} finally {
  await send('Target.disposeBrowserContext', { browserContextId });
  socket.close();
}
