# Android

Сообщение в ИИ-помощнике уходит на `POST {API_BASE}/assistant`.

По умолчанию `API_BASE` — `http://10.0.2.2:8000` (эмулятор видит backend на этой машине). Для телефона в той же сети передайте адрес при сборке:

```bash
./gradlew :app:assembleDebug -PAPI_BASE=http://192.168.31.228:8000
```

Нужен запущенный `scripts/deploy.sh`: backend на порту 8000 и AI на порту 8100.
