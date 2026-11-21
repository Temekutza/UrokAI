# UrokAI: аудит и реализация grading pipeline

Дата: 2026-11-21  
Вердикт: **PARTIAL**

Система стала безопаснее для пилотной разработки, но не готова к пилотному выставлению оценок: vision-узел недоступен из текущего окружения, а teacher-verified gold dataset отсутствует.

## 1. Backend audit

Фактический путь до изменений:

1. `frontend/src/features/review/ReviewPage.tsx` загружал скан повторно через общий document-assistant.
2. `frontend/src/shared/backend.ts` формировал свободный prompt «Проверь ученическую работу».
3. `backend/src/api/documents.py` пересылал файл в AI без grading-контракта.
4. `ai/src/documents.py` выполнял OCR через Yandex/vision fallback.
5. При полном провале OCR `ai/src/main.py` всё равно передавал локальному шаблону фразу о непрочитанном фото.
6. `ai/src/reply.py` возвращал общий «Черновик проверки», который frontend сохранял как успешный разбор.
7. Оценка и аннотации хранились в `submissions.json`; итоговая оценка синхронизировалась в SQL `work_grades`.

Подтверждённые проблемы:

- ложный успешный grading при провале OCR;
- свободный текст вместо валидируемого результата;
- отсутствие обязательной связи issue → OCR evidence → criterion;
- отсутствие реального production-получения координат;
- единый full-page OCR без targeted reinspection;
- generic assistant смешивал recognition и grading;
- runtime-хранилище submissions — JSON-файл, а не транзакционная PostgreSQL-модель;
- Celery/Redis и отдельные очереди отсутствуют;
- синхронный check endpoint пока блокирует HTTP-запрос;
- library assets были доступны без авторизации;
- учитель видел задания других учителей;
- пароли demo-аккаунтов хранятся открытым текстом;
- frontend имеет overlay, но ранее получал только заранее заданные/mock annotations.

## 2. Реализованная архитектура

Новый основной маршрут:

1. `POST /submissions/{id}/check` доступен только владельцу-учителю.
2. Backend открывает уже сохранённые файлы; повторная загрузка из browser не нужна.
3. AI `POST /v1/review` проверяет тип/размер и безопасно декодирует изображение.
4. EXIF orientation исправляется только в производной JPEG; исходник не изменяется.
5. Qwen3-VL получает отдельный prompt recognition с правилом «не исправлять ученика».
6. OCR blocks валидируются и приводятся к координатам `[0,1]`.
7. Без текста возвращается `NEEDS_BETTER_IMAGE`; grading не запускается.
8. Без критериев возвращается `NEEDS_HUMAN_REVIEW`; grading не запускается.
9. Qwen3-32B получает отдельный prompt и JSON mode.
10. Issue принимается только если criterion существует, block существует, а `student_evidence` дословно присутствует в OCR block.
11. Геометрия issue наследуется только от связанного OCR block; координаты не придумываются.
12. Backend сохраняет recognition, issues, model/prompt versions, timings и draft annotations.
13. Итоговая `grade` остаётся `null`, status остаётся `pending`.
14. Только teacher PATCH с оценкой 1–5 переводит работу в `completed` и публикует её в журнале.

Файлы:

- `ai/src/review_models.py`: строгие RecognitionBlock/ReviewIssue/ReviewResult.
- `ai/src/review_prompts.py`: раздельные versioned recognition/grading prompts.
- `ai/src/review.py`: preprocessing, normalization, fail-closed orchestration и evidence validation.
- `ai/src/ollama.py`: JSON mode с temperature 0.
- `ai/src/main.py`: `/v1/review`; generic grading больше не отвечает при unreadable OCR.
- `backend/src/features/review.py`: транспорт backend → AI.
- `backend/src/api/submissions.py`: teacher-owned check, сохранение draft и annotations.
- `backend/src/features/submissions.py`: processing status, grade/geometry validation.
- `frontend/src/features/review/ReviewPage.tsx`: сохранённые работы используют новый endpoint.
- `frontend/src/features/review/ReviewScan.tsx`: annotations фильтруются по странице.
- `backend/src/api/library.py`: авторизация library и assets.
- `backend/src/features/assignments.py`, `backend/src/api/assignments.py`: изоляция заданий учителей.

## 3. OCR benchmark

- Baseline generic OCR: фактически выполним, но при OCR failure создавал фиктивный draft; метрики качества `N/A`.
- Новый pipeline unit/integration fixtures: корректно отличает unreadable/missing criteria и отбрасывает issue без evidence.
- Live demo scan `work-1.jpg`: vision endpoint не достигнут; до исправления — HTTP 500 примерно через 133 с, после исправления — HTTP 200 `NEEDS_BETTER_IMAGE` за 5.15 с.
- CER/WER/Exact Match/numeric accuracy: `N/A`, gold transcription отсутствует.
- PaddleOCR/docTR comparison: `NOT TESTED`; зависимости не устанавливались без gold dataset и доступного baseline.

## 4. Grading benchmark

- Installed grader: `intime-qwen3-32b:latest`, Qwen3-32B GGUF Q5_K_M.
- Structured JSON и evidence filter покрыты тестами.
- Реальный grading demo-скана не запущен, потому что recognition fail-closed завершился до grading.
- Precision/Recall/F1/false-positive rate/score MAE: `N/A`.
- Важное достигнутое свойство: OCR failure и отсутствие критериев создают 0 автоматических issues и 0 опубликованных оценок.

## 5. Localization benchmark

- Нормализованный bbox валидируется на диапазон и выход за страницу.
- Qwen coordinates >1 трактуются как диапазон 0–1000 и нормализуются.
- Issue может быть `LOCATED` только при наличии geometry связанного OCR block.
- Frontend сохраняет overlay при zoom, потому что использует относительные координаты.
- IoU и inverse perspective mapping: `N/A`; gold polygons и perspective pipeline отсутствуют.

## 6. GPU benchmark

- Видимая GPU: NVIDIA GeForce RTX 4090, 24564 MiB, driver 580.178.04.
- Во время аудита Qwen3-32B Q5_K_M занимал 22780 MiB, 100% GPU; свободно было около 1000 MiB.
- Ollama reported context для загруженного процесса: 2048, модельный максимум: 40960.
- Qwen3-VL и RTX 5070 Ti из схемы локально не видны; remote endpoint настроен, но TCP connection недоступен.
- RTX 4070 Ti локально не видна; recommend endpoint настроен, inference не проверен.
- Peak VRAM нового pipeline: `NOT TESTED`; отсутствует работающий vision request.

## 7. Test report

- AI: 37 passed.
- Backend: 40 passed.
- Frontend: TypeScript check и production build passed.
- Live AI service startup: passed.
- Live review of anonymized demo scan: fail-closed passed, `NEEDS_BETTER_IMAGE`, 5.15 s.
- Full browser E2E: `NOT TESTED`.
- PostgreSQL/pgvector live schema: `NOT TESTED`; tests используют SQLite, production может fallback на SQLite.
- Celery/Redis: отсутствуют.

## 8. Known limitations

- Нет подтверждённого gold dataset, поэтому качество модели не измерено.
- Нет доступного Qwen3-VL endpoint; распознавание реальной рукописи не проверено.
- PDF review endpoint пока не rasterizes pages и передаёт PDF преподавателю.
- Нет OCR fallback с geometry (PaddleOCR/docTR).
- Нет targeted crop reinspection и калибровки confidence.
- Нет inverse mapping для deskew/perspective, только EXIF transpose.
- Нет background queue, idempotency key и distributed lock.
- Нет редактирования OCR block в UI и частичного regrade.
- Submissions/review history не версионируются в SQL; JSON storage не подходит для production races.
- Нет hash password storage.
- Нет retention/deletion policy и документированного legal basis.

## 9. Release readiness

- Upload and immutable source storage: PASS.
- Structured recognition contract: PASS на unit level, live model BLOCKED.
- Unreadable fail-closed: PASS.
- Criterion-required grading: PASS.
- Evidence-required issues: PASS.
- Image localization: PARTIAL.
- Teacher confirmation before publication: PASS.
- Persistence after refresh: PASS для текущего JSON/SQL prototype.
- Representative quality benchmark: BLOCKED.
- Critical access checks: PARTIAL. Submission/file/assignment ownership и обязательный login для library покрыты тестами, но у library schema нет owner/tenant.
- Overall: **PARTIAL**, не `READY`.

Следующий обязательный шаг: восстановить доступ к Qwen3-VL, вручную разметить обезличенную выборку и только затем сравнивать Qwen3-VL, preprocessing и OCR fallback по CER/false positives/teacher time.
