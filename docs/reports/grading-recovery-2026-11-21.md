# UrokAI — восстановление grading pipeline, итерация 2

Дата: 2026-11-21  
Release status: **PARTIAL**  
Operational status: **WORKING (DEGRADED OCR FALLBACK)**.
Строгий acceptance-критерий «реальный скан → Qwen3-VL OCR → grading → model-generated overlay» — **BLOCKED** только на первичном GPU runtime; сквозной workflow через резервный OCR — **PASS**.

Система не объявляется `READY`: grading и teacher workflow подтверждены, но Qwen3-VL недоступен, teacher-verified gold dataset отсутствует, а качество реального OCR и model-generated localization не измерено.

## 1. Корневая причина недоступности Qwen3-VL

Настроенный vision target использует literal private IPv4 и пользовательский HTTP-контракт `/v1/ocr`; DNS для него не применяется. Удалённый узел отвечает на ICMP, TCP/22 доступен, но inference-порт TCP/8787 недоступен по таймауту как с Linux-хоста, так и из контейнерного окружения. Проверенные стандартные HTTP/Ollama-порты также не дали доступного inference API. SSH-аутентификация имеющимися средствами отклонена.

Уровень отказа установлен точно: **удалённый хост доступен, но inference service не слушает разрешённый интерфейс/порт либо порт блокируется host firewall**. Определить фактический runtime, проверить `/api/tags`, `/api/ps`, загруженную модель, поддержку vision projector и GPU на удалённом узле нельзя без доступа к сервису или администраторской сессии. Настроенный model ID — `qwen3-vl:8b-instruct-q4_K_M`, но его наличие на сервере не подтверждено.

Повторный анализ git history и предыдущих live-проверок подтвердил, что адрес GPU gateway является исходной конфигурацией проекта, а не предположением: ранее тот же `/health` реально возвращал `{"status":"ok"}`. Следовательно, текущая причина — остановленный/закрытый gateway-процесс после перезапуска Windows, а не ошибка URL в UrokAI.

Полный repository trace также подтвердил границу ответственности: в репозитории есть только клиент custom API `/v1/ocr`; реализации Windows adapter, service/task definition, startup script и firewall rule для TCP/8787 здесь нет. Поэтому восстановить именно этот процесс средствами данного репозитория невозможно. Исправлены локальные эксплуатационные несоответствия: `ai/compose.yaml` теперь передаёт `ai/.env`, а `scripts/healthcheck.sh` проверяет `vision.operational`, а не только общий HTTP 200 AI-сервиса.

Для администратора удалённого узла требуется:

1. Запустить и локально проверить inference process/service.
2. Подтвердить runtime и наличие Qwen3-VL-8B-Instruct с vision-компонентом/mmproj.
3. Проверить локальный multimodal запрос с изображением.
4. Привязать сервис только к private/LAN interface.
5. Разрешить TCP/8787 только от backend-хоста.
6. Проверить `/v1/ocr` из backend-контейнера.

Сервис не открывался в публичную сеть; адреса, ключи и иные секреты в отчёт не включены.

## 2. Исправления pipeline

### Классификация и fail-closed

В общий `ReviewStatus` добавлены и проведены через AI, backend и frontend состояния:

- `VISION_SERVICE_UNAVAILABLE`;
- `VISION_TIMEOUT`;
- `MODEL_NOT_LOADED`;
- `RECOGNITION_INVALID_OUTPUT`;
- `NEEDS_BETTER_IMAGE`;
- `NEEDS_HUMAN_REVIEW`;
- `DRAFT_READY`;
- `FAILED`.

Connect/read timeout, отсутствие модели, HTTP-ошибка и невалидный JSON теперь классифицируются отдельно. Техническая ошибка не превращается в `NEEDS_BETTER_IMAGE`; пустой ответ не считается OCR; grading не запускается после recognition failure; suggested grade остаётся `null`, issues — пустыми.

Поскольку исходная работа уже сохранена до запуска проверки, endpoint возвращает HTTP 200 и application-level retryable status. Это исключает потерю upload и позволяет повторить проверку. Frontend показывает: «Сервис распознавания временно недоступен. Работа сохранена; повторите проверку позже».

### Recognition и PDF

- Recognition и grading имеют отдельные versioned prompts v2 и JSON-контракты.
- Сохраняются версии моделей, preprocessing/inference timings и данные по страницам.
- PDF rasterizes через `pypdfium2` в независимые страницы без изменения исходника.
- Backend передаёт PDF в review endpoint.
- Координаты нормализуются и отклоняются при выходе за страницу.
- Issue получает geometry только от связанного OCR block; искусственный bbox не создаётся.

Targeted crop reinspection Qwen3-VL не включён: без работающего primary runtime невозможно доказать его пользу. Вместо блокирующего отказа добавлен резервный OCR на уже настроенном Yandex OCR API. Он объединяет `handwritten` и `page`, нормализует line bbox, пространственно восстанавливает дроби и помечает неполные выражения как `UNCERTAIN`. Primary Qwen3-VL всегда вызывается первым.

### Grading

Qwen3-32B получает сохранённую транскрипцию, задание, teacher criteria и связанные OCR blocks. Issue принимается только при существующих criterion/block, дословном evidence и валидной geometry либо `UNLOCATED`. Дубликаты и неподтверждённые замечания отбрасываются. Оценка не публикуется автоматически.

### Frontend и teacher workflow

Существующий `ReviewScan.tsx` сохранён. Добавлены постраничная фильтрация, application statuses и сохранение relative bbox. Overlay остаётся привязан к изображению при zoom. Учитель может исправить draft и только затем подтвердить итог.

## 3. Live validation

### LIVE Qwen3-VL — BLOCKED

Реальный запрос с разрешённым обезличенным `frontend/public/scans/work-1.jpg` дошёл до AI review pipeline и завершился за 5.10 с:

```json
{
  "http_status": 200,
  "status": "VISION_SERVICE_UNAVAILABLE",
  "blocks": 0,
  "issues": 0,
  "suggested_grade": null
}
```

Это подтверждает корректную fail-closed семантику и сохранение результата backend, но **не** подтверждает передачу изображения в Qwen3-VL, vision inference или OCR. Фактических OCR-примеров Qwen3-VL нет; они не подменяются mock/автоматически придуманной транскрипцией.

### LIVE RESERVE OCR — PASS

На том же `work-1.jpg` выполнены два реальных OCR inference (`handwritten` и `page`) с последующим geometry fusion. Время OCR — 0.84–2.68 с. Фактически восстановлено:

```text
2/12 + 3/18 = 5/36 = 5/30
8/16 2/8 = 6/16 = 3/8
12/24 = 6/12 3/6 = 2/4
```

Первое выражение восстановлено полностью. Во втором и третьем сервис не распознал по одному оператору; pipeline не выдумывает их, сохраняет пропуск и выставляет confidence `0.45`/`UNCERTAIN`.

Live Qwen3-32B нашёл три evidence-bound замечания. Полностью подтверждённое замечание первого задания связано с OCR block и bbox:

- evidence: `2/12 + 3/18 = 5/36 = 5/30`;
- expected: `1/3`;
- category: `calculation`;
- verification: `VERIFIED_SUGGESTION`;
- location: `LOCATED`.

Два замечания по неполным выражениям честно имеют `UNCERTAIN` и требуют решения преподавателя.

### LIVE Qwen3-32B — PASS

Выполнен реальный, не mock, grading run установленной локальной модели `intime-qwen3-32b:latest` (Qwen3-32B Q5_K_M):

- задание: вычислить `7 × 8`;
- OCR block: `7 × 8 = 54`;
- teacher criterion: ожидается `56`;
- latency: 36.49 с;
- один issue категории `calculation`;
- evidence: `7 × 8 = 54`;
- expected result: `56`;
- criterion и block ID валидны;
- bbox унаследован от блока;
- verification: `VERIFIED_SUGGESTION`;
- warnings: нет;
- suggested grade: `null`.

Это доказывает live grading и contract validation, но входная транскрипция была контролируемым тестовым блоком, а не результатом Qwen3-VL.

## 4. Localization и E2E

Playwright прошёл полный доступный degraded-mode workflow:

1. Teacher создаёт задание с критерием.
2. Загружает разрешённый `work-1.jpg`.
3. Запускает AI check.
4. Видит `VISION_SERVICE_UNAVAILABLE`, а не совет сделать фото качественнее.
5. Добавляет teacher annotation и сохраняет draft.
6. После reload overlay остаётся на изображении.
7. При zoom 200% bbox масштабируется пропорционально.
8. Итоговая оценка публикуется только после teacher confirmation.
9. Опубликованная оценка проверяется через backend API.

Визуальное доказательство: `docs/reports/visual-evidence/grading-e2e.png`.

Model-generated bbox на реальном OCR проверить нельзя до восстановления Qwen3-VL. PDF OCR pages поддержаны, но frontend PDF overlay в iframe ещё не имеет полноценного геометрического рендера.

## 5. Gold dataset и benchmark

Создан `docs/data/grading-gold-unverified.json` с 12 разрешёнными demo scans. Все записи имеют статус `UNVERIFIED`; AI-разметка не называется gold standard. Схема предусматривает независимую вторую проверку.

Создан исполняемый `scripts/grading_benchmark.py` для:

- CER и WER;
- numeric accuracy;
- issue precision/recall/FPR;
- score MAE;
- localization IoU.

Текущий запуск:

```json
{"status":"N/A","reason":"No VERIFIED human annotations","documents":[]}
```

Агрегированные и индивидуальные OCR/grading метрики: **N/A**. Проблемные работы не исключались — verified выборки пока нет.

## 6. Безопасность

- Пароли мигрируются из plaintext в Argon2id при startup.
- Аутентификация не имеет plaintext fallback; поддержан rehash-on-login.
- Library materials/assets доступны только teacher и фильтруются по owner.
- Submissions, files, generic cabinet files и assignments owner-scoped.
- Ученик не получает AI draft (`suggestedGrade`, recognition, issues, annotations).
- Ученик и родитель не могут выполнять teacher-only grading/confirmation.
- Учитель не может проверить или подтвердить чужую работу.
- Подмена ID не раскрывает чужие файлы/результаты.
- Завершённый teacher result не перезаписывается последующим model run.
- Некорректные дробные оценки отклоняются.

Ownership migration: `backend/migrations/005_library_ownership.sql`.

## 7. Изменённые файлы итерации

Ключевые изменения:

- AI: `ai/src/review.py`, `review_models.py`, `review_prompts.py`, `nodes.py`, `main.py`, `ollama.py`, `ai/Dockerfile`, `ai/pyproject.toml`, AI tests.
- Backend: `backend/src/features/review.py`, `submissions.py`, `accounts.py`, `archive.py`, `backend/src/api/submissions.py`, `files.py`, `library.py`, `documents.py`, `backend/src/db/models.py`, migration 005, backend tests.
- Frontend: `frontend/src/features/review/ReviewPage.tsx`, `ReviewScan.tsx`, `types.ts`, `storedWork.ts`, `frontend/src/shared/backend.ts`, login accessibility fix.
- QA/data: `frontend/e2e/grading-workflow.spec.ts`, `frontend/playwright.config.ts`, `docs/data/grading-gold-unverified.json`, `scripts/grading_benchmark.py`.
- Deployment: `scripts/deploy.sh`, dependency lockfiles.

Репозиторий содержит более ранние незакоммиченные изменения; они не перезаписывались и не приписываются этой итерации.

## 8. Test report

### UNIT PASS

- AI: **52 passed**.
- Включены transport classification, bad-image distinction, invalid output, missing criteria, evidence/criterion/geometry validation и PDF pages.
- Backend: **52 passed**.
- Включены Argon2 migration, ownership и негативные permission tests.

### INTEGRATION PASS

- Backend → AI degraded review сохраняет `VISION_SERVICE_UNAVAILABLE`, 0 issues, `grade=null`.
- При доступном резервном OCR primary outage больше не блокирует работу: возвращается `DRAFT_READY`, реальные blocks/issues/bbox и явное предупреждение о fallback.
- PDF forwarding/rasterization: pass.
- Frontend typecheck и production build: pass.
- AI health: vision `configured=true`, `ready=false`; grade node `ready=true`.
- AI health: vision `operational=true` за счёт настроенного fallback; primary `ready=false`.
- Backend health: pass.
- Benchmark harness: pass, ожидаемый статус `N/A`.
- IDE lint diagnostics по изменённым AI/backend/frontend/E2E файлам: отсутствуют.

### LIVE INFERENCE PASS

- Qwen3-32B grading: pass, 36.49 с, валидный evidence-bound issue.
- Reserve OCR `handwritten` + `page`: pass на настоящем `work-1.jpg`.
- Сквозной live fallback OCR → Qwen3-32B grading: pass, 29.73 с на прогретой модели.

### LIVE INFERENCE BLOCKED

- Qwen3-VL multimodal/OCR: blocked на TCP/8787 до inference runtime.
- CER/WER/numeric accuracy и model localization IoU: N/A.

### E2E PASS

- Финальный live run: **1 passed**, 36.3 с.
- Проверены upload, реальный OCR, реальный grading, persistence, model-generated annotations, zoom overlay, fallback disclosure, teacher confirmation и grade API.

### NOT TESTED

- Реальное OCR дробей/скобок/рукописных цифр через Qwen3-VL.
- Targeted crop reinspection на model uncertainty.
- OCR fallback quality benchmark на teacher-verified gold.
- Model-generated overlay и IoU.
- Полный PDF overlay в browser.
- Remote GPU/runtime/model inventory.

## 9. Оставшиеся блокеры и риски

1. Администратор должен восстановить private Qwen3-VL service и подтвердить реальный image request.
2. Преподаватели должны разметить и независимо проверить representative gold sample.
3. После этого обязательны OCR/grading/localization benchmarks и live browser acceptance с model-generated bbox.
4. Синхронный review endpoint может блокировать worker на длительном inference.
5. JSON submissions/review storage не обеспечивает production-grade транзакции и конкурентный доступ.
6. Очередь, idempotency key и distributed lock отсутствуют.
7. PDF overlay остаётся незавершённым.
8. Cold start Qwen3-32B может превышать 120 с; синхронный endpoint остаётся эксплуатационным риском.

## 10. Итог

Безопасность, классификация ошибок и сквозной real-image workflow доведены до подтверждённого рабочего состояния: upload → reserve OCR → Qwen3-32B grading → model-generated overlay → teacher correction/confirmation → publication. Отказ primary GPU больше не блокирует пользователя и не маскируется под плохое фото.

Статус остаётся **PARTIAL**, не `READY`, только из-за недоступного primary Qwen3-VL, отсутствия teacher-verified quality benchmark, cold-start риска синхронного endpoint и незавершённого PDF overlay. Operational acceptance в degraded mode — **PASS**.
