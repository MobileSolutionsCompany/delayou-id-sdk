# Vue 3 и Delayou ID

[Компонент приложения](App.vue) показывает гостя, вошедшего пользователя и ошибку загрузки. Вход открывается по ссылке, выход отправляется HTML-формой. Компонент запрашивает идентификатор через [loadSubject](../profile.js). Обмен кода и хранение сеанса выполняет [сервер Node.js](../../server.mjs).

## Запуск

1. [Скачайте ZIP](https://codeload.github.com/MobileSolutionsCompany/delayou-id-sdk/zip/refs/tags/node-custom-routes-v2) и откройте `examples/node-custom-routes`. Понадобятся Node.js 22.12+ из ветки 22 либо Node.js 24+ и Redis.
2. Выполните `npm ci`. Зарегистрируйте локальное приложение и заполните `.env.local` по [инструкции для сервера](../../README.md). Для Vue 3 подходят как `/auth/callback` и `/`, так и свои адреса возврата.
3. Из того же каталога выполните:

```sh
npm ci --prefix frontends/vue
npm run build --prefix frontends/vue
npm start -- vue
```

Откройте адрес приложения из Callback URI, например `http://127.0.0.1:13748/`. После входа на главной появится ваш ID. Нажмите «Выйти» и откройте `/api/profile` — сервер ответит `401`.

Для переноса в существующий проект скопируйте компонент и `profile.js`, поправьте относительный импорт и подключите компонент на странице. Разместите серверные маршруты входа, профиля и выхода на том же origin, что и фронтенд. [Документация Vue](https://vuejs.org/guide/quick-start.html)
