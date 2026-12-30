# MediaHelperBot

Telegram-бот на [Telegram Serverless](https://core.telegram.org/bots/serverless):
пересылает материалы из личных сообщений боту в заданный чат (или тему форума).
Сервер, Docker и постоянный процесс не нужны — код исполняется в V8-изоляте
Telegram, апдейты приходят через webhook.

## Возможности

- Пересылка фото, видео, документов, аудио, GIF, стикеров, voice и video_note
  через `api.copyMessage` по `file_id` — без скачивания и лимита 20 МБ.
- Команда `/start` присылает приветствие с кратким описанием возможностей.
- Inline-кнопки под приветствием и подсказками: «Что можно отправить»,
  «Комментарий» и ссылка «График дежурств». Нажатия обрабатываются через
  `handlers/callback_query.js`.
- Техническая команда `/nextschedule` присылает в ЛС сообщение(я) для ближайшей
  предстоящей даты графика — в том же формате, что уходит в тему дайджеста.
- В целевой чат пересылаются только комментарии — текстовые сообщения в формате
  `Комментарий: текст` (регистр и пробелы вокруг `:` не важны). Остальной текст
  не пересылается: в ответ приходит подсказка о формате.
- Ссылка на автора: `@username` (кликабельно) или `id…` с `tg://user?id=…`,
  если username нет. Текст комментария экранируется под HTML.
- Альбом: каждый файл пересылается отдельным сообщением; строка автора,
  «Сообщение передано» и подсказка — один раз на альбом (маркер в `kv`, TTL 60 с).
- Одноразовая подсказка про формат комментария на чат.
- Allowlist пользователей (`ALLOWED_USER_IDS`).
- Если целевой чат не форум, отправка повторяется без `message_thread_id`.
- Ошибка пересылки и неподдерживаемый тип сообщения объясняются пользователю
  в чате; оператору доступен `console.error`.
- Ежедневный дайджест дежурств: в 12:00 МСК бот запрашивает
  `https://mediahlg.ru/api/bot/schedule` и отправляет в отдельную тему
  сообщение о дежурстве на следующий день. Если у дня несколько записей
  (утро/вечер) — по сообщению на каждую. Без дежурных, с одним дежурным и с
  пустым списком песен сообщение тоже формируется (см. формат ниже).

## Требования

- Node.js 18+ (CLI `tgcloud`).
- Бот, созданный в @BotFather, с включённым **Serverless**.
- Бот добавлен в целевой чат администратором.

## Конфигурация

Все настройки — в `tgcloud/lib/config.js` (на платформе нет env-переменных):

```js
export const TARGET_CHAT_ID = -1002421282370;        // id чата
export const TARGET_THREAD_ID = 2;                   // id темы форума или null
export const TARGET_THREAD_SCHEDULE_ID = null;       // тема дайджеста или null
export const ALLOWED_USER_IDS = [];                  // пусто — доступ всем
```

> В репозитории сейчас **dev-значения** (тестовый бот и чат). Перед прод-деплоем
> замените их. `TARGET_CHAT_ID = 0` останавливает модуль на старте с ошибкой,
> а `TARGET_THREAD_SCHEDULE_ID = null` выключает дайджест: задача пишет ошибку
> в лог и ничего не отправляет.

Рекомендуется ограничить доступ: `ALLOWED_USER_IDS = [790807219]`.

### Дайджест дежурств

Задача `tgcloud/tasks/sendDutySchedule.js` запускается по расписанию из
`tgcloud.jsonc` каждый день в `0 9 * * *` UTC (12:00 МСК). Она запрашивает
публичный GET `https://mediahlg.ru/api/bot/schedule` (без авторизации; если
платформа не может достучаться напрямую, используется резервный
`https://mediahlg-ru.translate.goog/...` с тем же JSON),
берёт записи на **следующий день по Москве** и отправляет по сообщению на
каждую запись в тему `TARGET_THREAD_SCHEDULE_ID` (чат — `TARGET_CHAT_ID`).

Формат сообщения:

```text
📅 Дежурство на {date}

👥 За экраном:
• {on_duty[0]}
• {on_duty[1]}
📝 Песни:
• {songs[0]}
...


🔄 Актуальный график:
https://mediahlg.ru
```

- `on_duty` пуст → `❗ На эту дату дежурные не назначены.`
- Значение в `on_duty`, похожее на Telegram-логин (латиница, цифры, `_`,
  5–32 символа, допускается ведущий `@`), выводится ссылкой `@login`;
  остальные значения (имена) — обычным экранированным текстом.
- Один дежурный → его имя и `⚠️ Требуется ещё один служитель!`
- Песен нет → `• —`; песен больше пяти — выводятся все.
- Команда `/nextschedule` (в ЛС боту) показывает, что будет отправлено для
  ближайшей предстоящей даты (сегодня или позже по Москве), включая все записи
  этой даты; при отсутствии записей отвечает, что предстоящих дежурств нет.
- Если на завтра записей нет, API недоступен или ответ не 200 — задача
  пишет ошибку в `console.error` и ничего не отправляет (ретраев нет).

## Локальные проверки

```bash
npm install
npm test              # node:test, 67 тестов
npm run coverage      # c8 + coverage/lcov.info
```

Прогон кода на платформе (реальный Bot API и база):

```bash
# настройка: бот, чат, права, тема — ничего не отправляет
npx tgcloud run tasks/checkTarget '{}'

# хендлер на синтетическом апдейте; сообщения реально уйдут в TARGET_CHAT_ID
npx tgcloud run handlers/message "{ chat: { id: 5 }, from: { id: 42, username: 'tester' }, message_id: 1, text: 'Комментарий: тест' }"

# дайджест дежурств на завтра; отправит реальные сообщения в тему
npx tgcloud run tasks/sendDutySchedule '{}'

# очередь задач и расписания с next run (UTC)
npx tgcloud tasks
```

Для команд нужен `TGCLOUD_TOKEN` (CI) или выполненный `npx tgcloud login`.

## Деплой в продакшен (новый бот, чат, топик)

### 1. Подготовить бота

1. @BotFather → `/newbot` → имя и username. Токен бота сохраните, но **коду он
   не нужен** — с Bot API работает платформа.
2. @BotFather → ваш бот → **Serverless** → включить.
3. @BotFather → ваш бот → **Serverless** → **CLI Access** → **Access token**.
   Это отдельный токен вида `app<id>:<secret>`, он нужен `tgcloud login`.

### 2. Подготовить чат и топик

1. Создайте супергруппу (для топиков — форум с включёнными **Topics**) и тему.
2. Добавьте бота в чат **администратором**:
   - «Отправка сообщений» (`can_post_messages`) — обязательно;
   - «Управление темами» (`can_manage_topics`) — рекомендуется.
3. Узнайте id чата и темы:
   - откройте тему, скопируйте ссылку на любое сообщение:
     `https://t.me/c/2421282370/2` → чат `-1002421282370`, тема `2`;
   - либо добавьте в чат `@getidsbot` / `@username_to_id_bot`.
4. Если чат без топиков — `TARGET_THREAD_ID = null`.

### 3. Рабочая копия

Для прода лучше отдельная папка/клон: у dev и prod разные боты и разные
состояния `.tgcloud` (оно не коммитится). Не копируйте `.tgcloud/` из dev-папки:
это машинное состояние, привязанное к конкретному боту.

```bash
git clone <repo> mediahelperbot-prod
cd mediahelperbot-prod
npm install
```

### 4. Настроить конфиг

Отредактируйте `tgcloud/lib/config.js`: `TARGET_CHAT_ID`, `TARGET_THREAD_ID`,
`TARGET_THREAD_SCHEDULE_ID`, `ALLOWED_USER_IDS`.

### 5. Привязать и задеплоить

```bash
npx tgcloud login     # вставить CLI Access token прод-бота
npm test
npx tgcloud status    # что будет задеплоено
npx tgcloud push      # деплой модулей
npx tgcloud webhook   # ожидается "in sync"
npx tgcloud run tasks/checkTarget '{}'
```

`checkTarget` должен показать прод-бота, чат с нужным title, `status:
'administrator'` и `thread N is writable`.

Если папка уже была привязана к другому боту, после `login` выполните
`npx tgcloud fetch` — CLI обновит локальный snapshot под новый проект.

### 6. Проверить

1. Отправьте боту `/start` — должно прийти приветствие.
2. Отправьте фото, видео, альбом и комментарий (`Комментарий: текст`).
   Обычный текст без префикса в чат пересылаться не должен.
3. Проверьте, что материалы появились в нужной теме, а строка автора выглядит
   как `@username`.
3. `npx tgcloud webhook` — `pending updates: 0`, ошибок доставки нет.

## Обновление

```bash
npm test
npx tgcloud push
```

Полный `push` зеркалит проект: модули, удалённые локально, удаляются в облаке.
Точечный деплой: `npx tgcloud push tgcloud/handlers/message.js`.

## Откат

Истории деплоев нет — откат через git:

```bash
git revert <commit>
npm test
npx tgcloud push
```

## Логи и диагностика

- `npx tgcloud run <module> '<payload>'` — выполняет локальный код на платформе
  и печатает `console.*`, ошибки и время.
- `npx tgcloud webhook` — состояние доставки, последняя ошибка.
- @BotFather → бот → Serverless — консольный вывод при запуске хендлеров.
- Наш хендлер отправляет пользователю текст ошибки, поэтому сбой виден сразу.
- `npx tgcloud run tasks/checkTarget '{}'` — проверка чата, прав и темы.

Live-логов деплоя в CLI нет.

## CI/CD (GitHub Actions)

Деплой полностью автоматизирован: `.github/workflows/deploy.yml`.

Что делает workflow:

1. `npm ci`
2. `npm test`
3. генерирует `tgcloud/lib/config.js` из секретов репозитория
4. `npm run fetch` — создаёт снапшот облака на чистом раннере
5. `npm run deploy` — `tgcloud push`
6. `npm run webhook` — печатает состояние webhook

Триггеры: push в `main` при изменениях `tgcloud/**`, `scripts/**`,
`package.json`, `package-lock.json` или самого workflow; плюс ручной запуск
`workflow_dispatch`. Если ваша основная ветка называется иначе, поправьте
`branches` в `.github/workflows/deploy.yml`.

### Секреты

Settings → Secrets and variables → Actions → **New repository secret**:

| Секрет | Обязателен | Значение |
|---|---|---|
| `TGCLOUD_TOKEN` | да | CLI Access token прод-бота (`app<id>:<secret>`) |
| `TARGET_CHAT_ID` | да | id прод-чата, например `-1002421282370` |
| `TARGET_THREAD_ID` | нет | id темы; не создавайте секрет, если чат не форум |
| `TARGET_THREAD_SCHEDULE_ID` | да | id темы для ежедневного дайджеста дежурств |
| `ALLOWED_USER_IDS` | нет | id через запятую; пусто — доступ всем |

Или через `gh`:

```bash
gh secret set TGCLOUD_TOKEN --body "app<id>:<secret>"
gh secret set TARGET_CHAT_ID --body "-100..."
gh secret set TARGET_THREAD_ID --body "2"          # если есть топик
gh secret set TARGET_THREAD_SCHEDULE_ID --body "3" # тема дайджеста
gh secret set ALLOWED_USER_IDS --body "790807219"  # необязательно
```

### Защита прод-деплоя

В workflow указан `environment: production`. Чтобы деплой требовал ручного
подтверждения, создайте environment `production` в Settings → Environments и
добавьте **Required reviewers**. Параллельные запуски сериализуются через
`concurrency`, так что два деплоя не перезапишут друг друга.

### Важные нюансы

- В репозитории `tgcloud/lib/config.js` содержит **dev-значения**. В CI он
  перезаписывается значениями из секретов, поэтому прод-конфиг в git не нужен.
- Не запускайте `npx tgcloud push` вручную с прод-токеном после CI — вы
  задеплоете dev-конфиг. Прод обновляется только через workflow.
- Изменение только секретов не триггерит push — перезапустите workflow вручную
  (`workflow_dispatch`).
- Если появится база и `migrate`: в неинтерактивном окружении он требует
  `--safe --yes` (или `--dry-run` для проверки).
- Для локального деплоя без GitHub Actions: `TGCLOUD_TOKEN=... npm run deploy`
  (после `npm run fetch` на чистой машине).


## Ограничения

- Альбомы не группируются в `sendMediaGroup`: каждый файл — отдельное сообщение,
  порядок между инвокациями не гарантирован.
- Нет env/секретов: конфиг хранится в коде.
- Цена, квоты и лимит времени invocation в документации платформы не описаны.
- Задачи выполняются не более одного раза, таймеров нет.
- Расписание — только UTC, без таймзон; пропущенный тик не повторяется.
- Дайджест не проверяет, что тема `TARGET_THREAD_SCHEDULE_ID` существует:
  если темы нет, `sendMessage` падает, ошибка остаётся в логах.
- Vendor lock-in: SDK, SQLite и хостинг `tgcloud.ai`.

## Безопасность

- `.tgcloud/` (CLI-токен и snapshot) и `node_modules/` — в `.gitignore`.
- CLI Access token даёт доступ к проекту бота; не коммитьте его.
- Токен бота коду не нужен — не храните его в репозитории.
- Ограничивайте доступ через `ALLOWED_USER_IDS`.

## Структура

| Путь | Назначение |
|---|---|
| `tgcloud/handlers/message.js` | webhook-хендлер всех сообщений |
| `tgcloud/handlers/callback_query.js` | обработчик нажатий inline-кнопок |
| `tgcloud/lib/config.js` | чат, темы, allowlist |
| `tgcloud/lib/logic.js` | чистые хелперы: медиа, ссылки, фильтры |
| `tgcloud/lib/forwarding.js` | пересылка с внедряемыми `api`/`kv` |
| `tgcloud/lib/menu.js` | inline-кнопки и ответы на нажатия |
| `tgcloud/lib/schedule.js` | дата на завтра по МСК, выбор записей, формат сообщения |
| `tgcloud/tasks/checkTarget.js` | диагностика чата, прав и темы |
| `tgcloud/tasks/sendDutySchedule.js` | дайджест дежурств: GET API → сообщения в тред |
| `tgcloud.jsonc` | расписание `duty-digest` (09:00 UTC) |
| `tgcloud/schema.js` | схема БД (пока без таблиц) |
| `scripts/write-config.mjs` | генерация прод-конфига из env (CI) |
| `.github/workflows/deploy.yml` | CI-деплой через GitHub Actions |
| `tests/` | `node:test`, 67 тестов |
| `docs/tgcloud-sdk.md` | справочник SDK платформы |
| `AGENTS.md` | правила работы с проектом |
