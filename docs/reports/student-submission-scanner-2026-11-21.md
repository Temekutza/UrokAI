# UrokAI — мобильная сдача работ

Дата проверки: 21 ноября 2026.

## A. До изменений

- Кабинет ученика и карточка задания уже существовали.
- Форма принимала несколько файлов одним системным `input`.
- Отправка выполнялась одним `POST /submissions`, после чего результат зеркалировался в runtime workspace.
- Backend проверял сигнатуру JPG/PNG/WebP/PDF, лимит 20 МБ на файл и архивировал файлы в существующее защищённое хранилище.
- Доступ к файлам уже был связан с ролью и submission.
- Не было камеры, выбора источника, preview/editing, качества, сжатия, page order, черновика, пофайлового retry и атомарной финализации.
- Student endpoint не проверял, что assignment опубликован и принадлежит классу ученика.

## B. Реализованные сценарии

- Три источника: камера, галерея, файловый менеджер.
- Общий pipeline подготовки страниц для всех источников.
- Browser camera через `getUserMedia`, статическая рамка, `playsInline`, поддерживаемая вспышка и системный `capture` fallback.
- Preview, поворот на 90°, ручная обрезка четырёх краёв и три режима читаемости.
- Несколько страниц из разных источников, удаление и изменение порядка.
- Локальные предупреждения о разрешении, темноте, пересвете, блике и вероятном blur.
- Canvas-нормализация orientation, удаление EXIF/GPS из обрабатываемых изображений, adaptive JPEG и отсутствие upscaling.
- Поштучная загрузка с прогрессом, отменой, retry только незавершённых страниц и idempotency.
- Статус «сдано» появляется только после server-side finalize.
- Учитель получает обработанные source uploads в подтверждённом порядке через существующий storage/review flow.

## C. Новые frontend-компоненты

- `SmartSubmissionForm.tsx` — orchestration источников, страниц, прогресса, retry и finalize.
- `DocumentCamera.tsx` — camera lifecycle, overlay, torch и fallback.
- `PageEditor.tsx` — preview, crop, rotate и enhancement.
- `submissionImage.ts` — decode, orientation, canvas transform, quality analysis и compression.

## D. Backend

Добавлены:

- `POST /submissions/drafts`
- `POST /submissions/{id}/attachments`
- `PATCH /submissions/{id}/draft`
- `DELETE /submissions/{id}/attachments/{file_id}`
- `POST /submissions/{id}/finalize`

Backend теперь:

- проверяет роль, student ownership, assignment/class/status;
- скрывает незавершённые drafts и их файлы от преподавателя;
- сохраняет stable file ID, client ID, page order, source type, SHA-256, dimensions, warnings и transform metadata;
- проверяет реальную декодируемость изображений через Pillow;
- проверяет PDF через pypdf, encryption и количество страниц;
- делает finalize идемпотентным;
- сохраняет совместимый `files[]` для существующего grading pipeline;
- нормализует опубликованный rubric в стабильный `{id, label}`;
- запрещает перепривязку client ID к другим байтам и две активные попытки одного задания;
- защищает завершённую оценку от позднего ответа модели через `reviewEpoch`;
- запрещает удаление файла, на который ссылается submission.

## E. Image processing

Новые frontend-зависимости не добавлялись. Использованы `createImageBitmap`, Canvas и `toBlob`.

- Длинная сторона ограничена 2800 px только при необходимости.
- Маленькие изображения не увеличиваются.
- JPEG quality адаптируется от 0.90 до 0.82, если повторное кодирование неоправданно увеличивает файл.
- PNG из файлового менеджера может остаться PNG.
- PDF передаётся без JPEG-конвертации.
- HEIC/HEIF конвертируется только если браузер способен его декодировать; иначе показывается честный fallback.
- Координатное пространство grading — обработанный upload (`coordinateSpace: uploaded-source`). Учитель видит именно эту версию, поэтому inverse transform не требуется.

Автоматическое обнаружение четырёх углов, perspective correction и auto-capture оставлены в P1: они не блокируют надёжную ручную сдачу.

## F. Smart compression

Результат реального browser run сохранён в `docs/reports/submission-image-benchmark.json`.

- `work-1.jpg`: 115009 → 120470 байт (+4.7% из-за повторного кодирования, crop/rotation и удаления metadata).
- `work-2.jpg`: 114192 → 112120 байт (−1.8%).
- Оба demo-источника уже малы и имеют низкое разрешение; pipeline не делает upscaling.
- Визуальная геометрия проверена в E2E.
- OCR-сравнение не выдумывалось и не отмечено как выполненное.

## G. Camera UX

- Доступ запрашивается только после действия «Сфотографировать».
- Камера использует environment-facing ideal constraints без `exact`.
- Tracks останавливаются при закрытии и скрытии вкладки.
- При denied/no camera показывается понятное сообщение и системный file capture.
- Overlay статический и не выдаётся за автоматическое распознавание границ.

## H. Проверки

- Backend: `59 passed`.
- Frontend TypeScript: PASS.
- Frontend production build: PASS.
- Playwright: `11 passed`.
- Viewports: 320, 360, 375, 390, 430, 768 и 1440 px.
- Проверены fake camera, cleanup tracks, denied permission fallback, crop/rotate, две страницы, реальный draft/upload/finalize, teacher file access, network failure и retry.
- Проверены восстановление server attachments после reload и выбор действительно последней попытки.
- Backend security tests проверяют чужой draft, чужой файл, assignment forgery, corrupt image/PDF, duplicate upload, reorder, delete и idempotent finalize.

Fake camera не доказывает совместимость со всеми физическими смартфонами.

## I. Скриншоты

- `docs/screenshots/student-submission/01-source-menu-mobile.png`
- `docs/screenshots/student-submission/02-camera-overlay.png`
- `docs/screenshots/student-submission/03-page-preview.png`
- `docs/screenshots/student-submission/04-crop-rotate.png`
- `docs/screenshots/student-submission/05-multipage-ready.png`
- `docs/screenshots/student-submission/06-upload-progress.png`
- `docs/screenshots/student-submission/07-server-confirmed.png`
- `docs/screenshots/student-submission/08-network-error.png`
- `docs/screenshots/student-submission/09-desktop-submitted.png`

## J. Оставшиеся ограничения

P1:

- Проверка на физических iPhone/Safari и Android/Chrome.
- Серверная конвертация HEIC для браузеров без decoder.
- Dynamic polygon, document boundary detection и perspective correction.
- Сохранение frontend draft ID между сессиями.
- Калибровка quality thresholds и compression на большем наборе рукописной математики с Qwen3-VL.
- JSON submission storage защищён atomic replace и process-local lock, но не является multi-process transaction store.

P2:

- Auto-capture.
- tus/resumable chunks, если реальные размеры и сеть подтвердят необходимость.

## K. Release readiness

- Галерея / файл / camera source: **PASS** в Chromium.
- Camera permission denied fallback: **PASS**.
- Multi-page crop/rotate/order: **PASS**.
- Реальная backend upload/finalize: **PASS**.
- Network retry без повторной загрузки готовых страниц: **PASS**.
- Teacher authorized access: **PASS**.
- Grading file/order compatibility: **PASS** по backend integration tests.
- PDF validation/storage: **PASS**; многостраничный PDF направляется на ручную проверку без неверных overlays.
- HEIC: **PARTIAL** — browser-dependent decode.
- Физические iOS/Android устройства: **NOT TESTED**.
- Live Qwen3-VL compression comparison: **NOT TESTED**.
- Automatic boundary/perspective CV: **PARTIAL / P1**.

Итог: P0 browser flow готов и подтверждён реальной серверной отправкой. Выпуск на ограниченную web-аудиторию допустим после короткого smoke test на физических iOS/Android; заявлять полную device compatibility до него нельзя.
