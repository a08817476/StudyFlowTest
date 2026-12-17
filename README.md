# StudyFlow

Веб-приложение для учёбы: расписание занятий, дедлайны, календарь, профиль, друзья и уведомления.

## Возможности

- **Авторизация** — регистрация и вход по логину или email, сессии на `express-session`, пароли хешируются через `bcryptjs`.
- **Расписание** — синхронизация расписания группы с внешним API, ручное обновление и ежедневное автообновление по cron (04:00 МСК).
- **Дедлайны** — создание, редактирование, удаление, отметка о выполнении, теги, фильтры и сортировка.
- **Календарь** — отображение дедлайнов и занятий по дням.
- **Профиль** — смена группы, выбор аватара.
- **Друзья** — поиск пользователей, заявки в друзья, списки друзей.
- **Уведомления** — напоминания о дедлайнах (за 3 дня, 1 день, 5 часов и 1 час) и доставка в реальном времени через SSE.
- **Темы** — светлая и тёмная темы интерфейса.

## Стек

- **Backend:** Node.js, Express, PostgreSQL (`pg`), `express-session`, `bcryptjs`, `node-cron`
- **Frontend:** HTML, CSS, JavaScript без фреймворков

## Требования

- Node.js 22+ (используется встроенная поддержка `--env-file-if-exists`)
- PostgreSQL 14+

## Быстрый старт

```bash
# 1. Установить зависимости
npm install

# 2. Создать базу данных (скрипт создаёт только таблицы, не саму БД)
psql -U postgres -c "CREATE DATABASE \"StudyFloww\";"

# 3. Настроить подключение
cp .env.example .env
# отредактировать .env под свою БД (или изменить значения по умолчанию в server/db.js)

# 4. Создать таблицы (идемпотентно, можно запускать повторно)
npm run db:init

# 5. Запустить сервер
npm start
```

Приложение будет доступно по адресу: <http://localhost:3000>

### Запуск на Windows

Можно запустить `start-studyflow.cmd` — скрипт поднимет сервер в отдельном окне и откроет браузер.

### Доступ извне

```bash
ngrok http 3000
```

## Переменные окружения

Файл `.env` подхватывается автоматически при `npm start` и `npm run db:init`. Пример — в `.env.example`.

| Переменная | По умолчанию | Описание |
|---|---|---|
| `PGHOST` | `localhost` | Хост PostgreSQL |
| `PGPORT` | `5432` | Порт PostgreSQL |
| `PGUSER` | `postgres` | Пользователь БД |
| `PGPASSWORD` | `123` | Пароль БД |
| `PGDATABASE` | `StudyFloww` | Имя базы данных |
| `DATABASE_URL` | — | Строка подключения целиком (приоритетнее переменных выше) |
| `PORT` | `3000` | Порт HTTP-сервера |
| `SESSION_SECRET` | dev-значение | Секрет для подписи cookie сессии — обязательно поменять в продакшене |

Переменные окружения также можно задать вручную, без `.env` (их понимает `node-postgres`).

## Скрипты

| Команда | Описание |
|---|---|
| `npm start` | Запуск сервера |
| `npm run db:init` | Создание таблиц в существующей БД по `db/schema.sql` |

## Структура проекта

```text
.
├── db/
│   └── schema.sql              # SQL-схема БД (идемпотентная)
├── scripts/
│   └── init-db.js              # Применение схемы к БД
├── server/
│   ├── db.js                   # Пул подключений к PostgreSQL
│   ├── server.js               # Точка входа Express
│   ├── notifications/          # Шина событий и планировщик уведомлений
│   └── routes/                 # API-роуты
│       ├── auth.js             # /api/auth
│       ├── deadlines.js        # /api/deadlines
│       ├── notifications.js    # /api/notifications
│       ├── profile.js          # /api/user, /api/friends
│       └── schedule.js         # /api/schedule
├── view/                       # Фронтенд (HTML/CSS/JS)
│   ├── auth/                   # Страница входа и регистрации
│   ├── profile/                # Страница профиля
│   ├── schedule/               # Синхронизация расписания
│   ├── js/                     # Клиентская логика
│   ├── img/                    # Логотип и аватары
│   ├── mobile.html             # Главная страница приложения
│   └── style.css               # Общие стили
├── .env.example                # Пример переменных окружения
├── start-studyflow.cmd         # Запуск на Windows
├── start-studyflow.ps1
└── package.json
```

## API

Все защищённые маршруты требуют активную сессию (cookie `connect.sid`).

| Метод | Маршрут | Назначение |
|---|---|---|
| `POST` | `/api/auth/register` | Регистрация |
| `POST` | `/api/auth/login` | Вход по логину или email |
| `POST` | `/api/auth/logout` | Выход |
| `GET` | `/api/auth/me` | Текущий пользователь |
| `GET` | `/api/schedule?group=...` | Расписание группы |
| `POST` | `/api/schedule/sync` | Ручная синхронизация расписания |
| `GET` | `/api/deadlines` | Список дедлайнов пользователя |
| `POST` | `/api/deadlines` | Создать дедлайн |
| `PUT` | `/api/deadlines/:id` | Изменить дедлайн |
| `PUT` | `/api/deadlines/:id/complete` | Отметить выполненным |
| `DELETE` | `/api/deadlines/:id` | Удалить дедлайн |
| `PUT` | `/api/user/:id/avatar` | Сменить аватар |
| `PUT` | `/api/user/:id/group` | Сменить группу |
| `GET` | `/api/friends` | Список друзей |
| `GET` | `/api/friends/search?q=...` | Поиск пользователей |
| `GET` | `/api/friends/requests/incoming` | Входящие заявки |
| `GET` | `/api/friends/requests/outgoing` | Отправленные заявки |
| `POST` | `/api/friends/requests` | Отправить заявку |
| `POST` | `/api/friends/requests/:id/accept` | Принять заявку |
| `POST` | `/api/friends/requests/:id/decline` | Отклонить заявку |
| `DELETE` | `/api/friends/requests/:id` | Отменить свою заявку |
| `DELETE` | `/api/friends/:friendId` | Удалить из друзей |
| `GET` | `/api/notifications` | Список уведомлений |
| `GET` | `/api/notifications/unread-count` | Число непрочитанных |
| `GET` | `/api/notifications/stream` | SSE-поток обновлений |
| `POST` | `/api/notifications/:id/read` | Отметить прочитанным |
| `POST` | `/api/notifications/read-all` | Прочитать все |

## Примечания

- Скрипт `db:init` не создаёт базу данных — её нужно создать вручную (см. шаг 2).
- Расписание синхронизируется с внешнего API `gg-api.ystuty.ru`; для этого нужен доступ в интернет.
- Для продакшена обязательно задайте собственный `SESSION_SECRET` и не храните реальные пароли в репозитории.
