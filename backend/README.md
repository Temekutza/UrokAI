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

API: http://127.0.0.1:8000/docs

Приложение подключается только как `urokai`. `POSTGRES_HOST` — адрес сервера в сети `infr-0-1_shared`, не логин.

## Тесты

```bash
uv run pytest
```
