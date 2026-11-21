# Взаимодействие компонентов

- **Web и Android → Backend:** единый HTTP API через собственные API-клиенты.
- **Backend → AI:** `POST {AI_BASE_URL}/v1/assist`. Тело: `{ "prompt", "context", "provider" }`. `provider` равен `ollama` или `yandex`. Для облачной проверки можно передать `image_base64`, `criterion`, `examples`, `exercises`. Ответ: `{ "title", "items", "provider", "steps" }`. Локально `AI_BASE_URL=http://127.0.0.1:8100`.
- **Web → Backend:** `POST /api/assistant`. Nginx на порту 8080 снимает префикс `/api` и отдаёт запрос backend.
- **Android → Backend:** `POST {API_BASE}/assistant`. В эмуляторе `API_BASE=http://10.0.2.2:8001`.
- **AI → Backend:** доступ к данным и бизнес-операциям только через разрешённые методы Backend API.
- **Backend → PostgreSQL:** единственный прямой доступ к базе данных; остальным компонентам он запрещён.

**Контракты API** определяет компонент, который предоставляет интерфейс. Изменения, затрагивающие другие компоненты, 
согласовываются с их разработчиками.

FastAPI публикует описание HTTP API в формате **OpenAPI**. Генерацию клиентского кода по OpenAPI можно добавить позже; автоматическая синхронизация пока не предполагается.