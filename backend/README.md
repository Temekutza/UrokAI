# Backend

HTTP API на FastAPI. PostgreSQL подключается через SQLAlchemy. Сервер с pgvector, тип колонки — `Vector` из `db`.

## Окружение

Нужен [uv](https://docs.astral.sh/uv/) и Python 3.12. `uv sync` создаёт `.venv` и ставит зависимости из `pyproject.toml`.

```bash
cd backend
uv sync
```

Секреты лежат в `.env`. Шаблон — `.env.example`.

## Запуск

```bash
uv run uvicorn main:app --app-dir src --reload --env-file .env
```

API: http://127.0.0.1:8001/docs

`POST /assistant` пересылает запрос в AI (`AI_BASE_URL`, по умолчанию `http://127.0.0.1:8100`). Web ходит на тот же метод через `/api/assistant`.

`POST /documents` принимает PDF, PPTX, DOCX, TXT и изображения и передаёт файл в AI. Текст из PDF и DOCX читается там локально, снимок уходит в OCR.

Прикреплённые файлы, собранные презентации и ответы помощника сохраняются. Файлы лежат в `backend/data/files`, записи — в таблицах `cabinet_files` и `cabinet_notes`. Если PostgreSQL недоступен, записи пишутся в `backend/data/cabinet.sqlite`. `GET /files` и `DELETE /files/{id}` показывают и удаляют сохранённое.

Диалоги главной страницы лежат в `chat_threads` и `chat_messages` и видны только своему аккаунту: `GET /chats`, `POST /chats`, `GET /chats/{id}`, `POST /chats/{id}/messages`, `DELETE /chats/{id}`.

Приложение подключается только как `urokai`. `POSTGRES_HOST` — адрес сервера в сети `infr-0-1_shared`, не логин.

## Тесты

```bash
uv run pytest
```
