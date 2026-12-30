# Публикация vibemind.pro

Источник кода и проверки сборки – ветка `main` [PedFund/VibeMind-Pro](https://github.com/PedFund/VibeMind-Pro).

На VPS выкладку запускает `vibemind-pro-preview-deploy.service` после успешной проверки `mirror-ci.yml`. Активный релиз находится в `/opt/vibemind-pro/current`. Ключи и настройки приложения хранятся на сервере.

Для локальной разработки используйте Node.js 24. Скопируйте `.env.example` в `.env`, заполните настройки, затем выполните `npm ci`, `npm run db:push` и `npm run dev`.
