# Вход через Delayou ID в приложении Node.js

Пример запускается на Node.js 22+ и Redis. Он использует опубликованный `@delayou/id-sdk@0.1.0` через модуль `@delayou/id-sdk/node`. Сервер слушает `127.0.0.1`; порт и пути возврата берутся из ваших настроек.

1. Зарегистрируйте в тестовой среде проекта Callback URI `http://127.0.0.1:13748/login/complete` и Logout URI `http://127.0.0.1:13748/signed-out`.
2. [Скачайте ZIP с примером](https://codeload.github.com/MobileSolutionsCompany/delayou-id-sdk/zip/refs/tags/node-custom-routes-v1). Распакуйте архив, откройте терминал в каталоге `examples/node-custom-routes` и выполните `npm ci`.
3. Скопируйте `.env.example` в `.env.local`. Впишите `DELAYOU_ISSUER` и `DELAYOU_CLIENT_ID` из карточки приложения. Адреса `DELAYOU_CALLBACK_URI` и `DELAYOU_LOGOUT_URI` должны точно совпадать с зарегистрированными, включая порт и путь.
4. Укажите адрес доступного Redis в `DELAYOU_REDIS_URL`. Для локального запуска с адресом из шаблона можно выполнить `docker run --rm -d --name delayou-node-redis -p 127.0.0.1:16379:6379 redis:7-alpine`. Для `DELAYOU_SESSION_KEY` сгенерируйте ключ командой `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` и сохраните его в `.env.local`.
5. Запустите `npm start`, откройте `http://127.0.0.1:13748` (или свой порт) и войдите пользователем тестовой среды.

Сервер обрабатывает код входа на `/login/complete` и возвращает браузер на главную. В личном кабинете и в ответе `GET /api/profile` отображается идентификатор вошедшего пользователя. При нажатии «Выйти» сервер отзывает сеанс и направляет браузер на зарегистрированный Logout URI. Повторный запрос к `/api/profile` возвращает `401`.
