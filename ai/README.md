# AI

Локальный сервис помощника. Web и Android ходят в Backend, Backend ходит сюда.

## Запуск

```bash
cd ai
uv sync
uv run uvicorn main:app --app-dir src --host 127.0.0.1 --port 8100
```

`POST /v1/assist` принимает `{ "prompt", "context", "provider" }` и возвращает `{ "title", "items", "provider" }`.

`POST /v1/documents` принимает один или несколько файлов: PDF, PPTX, DOCX, TXT, JPEG, PNG, WEBP, GIF, BMP, TIFF. PDF, PPTX и DOCX читаются локально. Снимок и PDF без текстового слоя идут в OCR Яндекса.

`POST /v1/compose` по тем же файлам и заданию собирает новую презентацию. Модель обновляет содержание, файл оформляется в цветах кабинета.

```bash
curl -F "file=@work.pdf" -F "prompt=Проверь работу" -F "provider=yandex" \
  http://127.0.0.1:8000/documents
```

`AI_PROVIDER=local` отвечает сразу, без загрузки модели. `AI_PROVIDER=ollama` отправляет запрос на `OLLAMA_BASE_URL` (на этой машине Ollama слушает `127.0.0.1:11435`). Модель `intime-qwen3-32b` занимает почти всю видеокарту, поэтому по умолчанию она не вызывается.

Общий запуск всего проекта — `scripts/deploy.sh`.
