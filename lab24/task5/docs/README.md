# Lab 24, Task 5 — Users REST API (production-ready)

Группа: 478  Студент: Мандрыкин Никита

REST API для управления пользователями на Koa.js + MongoDB с документацией OpenAPI/Swagger,
тестами Jest, CI/CD GitHub Actions, метриками Prometheus, WebSocket-уведомлениями и Docker.

## Структура

```
task5/
├── src/
│   ├── app.js               # сборка Koa-приложения
│   ├── application.js       # DI-контейнер сервисов и контроллеров
│   ├── server.js            # точка входа (HTTP + WebSocket + Change Stream)
│   ├── config/              # конфигурация из переменных окружения
│   ├── controllers/         # user, auth, admin, system (health/ready/metrics/swagger)
│   ├── lib/                 # cache, mailer, wsHub, changeStream, metrics, openapi
│   ├── middleware/          # auth, error, logger, metrics, security, upload, validation
│   ├── models/              # доступ к коллекции users
│   ├── routes/              # маршруты Koa Router
│   ├── schemas/             # Joi-схемы валидации
│   └── services/            # бизнес-логика
├── tests/                   # unit, integration, e2e (Jest + supertest)
├── docs/                    # документация
├── migrations/              # миграции MongoDB
├── scripts/                 # seed-скрипт
├── docker/                  # Dockerfile (multi-stage, alpine)
└── docker-compose.yml       # приложение + MongoDB
```

CI/CD workflow расположен в корне репозитория: `.github/workflows/lab24-ci.yml`
(lint → tests → coverage → сборка и публикация Docker-образа в GHCR → деплой на staging).

## Эндпоинты

| Метод | Путь | Описание |
| --- | --- | --- |
| GET | `/health` | Проверка работоспособности (`status`, `uptime`, `db`) |
| GET | `/ready` | Готовность, список коллекций, статистика кеша |
| GET | `/metrics` | Prometheus-метрики (`http_requests_total`, длительности, память) |
| GET | `/api-docs` | Swagger UI (интерактивное тестирование) |
| GET | `/api-docs/openapi.json` | OpenAPI 3.0.3 спецификация |
| POST | `/api/auth/register` | Регистрация, выдача JWT + refresh |
| POST | `/api/auth/login` | Вход по email/паролю |
| POST | `/api/auth/refresh` | Ротация refresh-токена |
| POST | `/api/auth/logout` | Отзыв refresh-токена |
| GET | `/api/users` | Список с пагинацией, фильтрами, сортировкой, поиском |
| GET | `/api/users/search?q=` | Полнотекстовый поиск |
| GET | `/api/users/stats` | Агрегация: всего, средний возраст, по группам/курсам |
| GET | `/api/users/export?format=csv\|json` | Экспорт данных |
| POST | `/api/users/import` | Импорт JSON `{ "users": [...] }` (транзакция, роли admin/moderator) |
| GET | `/api/users/:id` | Пользователь по id |
| POST | `/api/users` | Создание (JWT) |
| PUT | `/api/users/:id` | Обновление (JWT, владелец или admin) |
| DELETE | `/api/users/:id` | Мягкое удаление `deleted_at` (JWT, владелец или admin) |
| POST | `/api/users/:id/avatar` | Загрузка аватара multipart/form-data (PNG/JPEG/WebP до 2 МБ) |
| GET | `/uploads/avatars/:file` | Получение аватара |
| GET | `/api/admin/users` | Список для роли admin |

## Возможности

- **Безопасность**: JWT (HS256) + refresh-токены с ротацией, bcrypt, Joi-валидация,
  защита от NoSQL-инъекций (запрет ключей `$` и `.`), security-заголовки, CORS whitelist,
  rate limiting (100 запросов в минуту на IP), секреты через env.
- **Кеширование**: TTL-кеш 60 секунд для списков, поиска, статистики и карточек,
  инвалидация по префиксу `users:` при любых изменениях.
- **WebSocket**: уведомления `user.created`, `user.updated`, `user.deleted` на порту `WS_PORT` (3011)
  через Change Stream коллекции `users` (пароль не передается). Подключение требует
  валидный JWT access-токен в query-параметре `?token=` или заголовке `Authorization`.
- **Email-уведомления**: имитация транспорта (Mailer) с журналом отправленных писем
  при регистрации/создании и обновлении профиля.
- **Soft delete**: удаление выставляет `deleted_at`, пользователь исключается из выборок.
- **Мониторинг**: JSON/pretty логи, Prometheus-метрики, `/health`, `/ready`.
- **Документация**: программная генерация OpenAPI 3.0.3 и Swagger UI на `/api-docs`.

## Запуск

```bash
cd lab24
npm install
npm start                 # http://localhost:3005, WebSocket ws://localhost:3011
npm run seed              # пересоздать демо-данные (admin@example.com / admin123)
npm run migrate           # применить миграции
npm run lint              # ESLint
npm test                  # Jest: unit + integration + e2e
npm run test:coverage     # покрытие > 80%
```

Если `MONGODB_URI` недоступен, приложение автоматически поднимает встроенный
MongoDB replica set через `mongodb-memory-server`.

### Docker

```bash
cd lab24/task5
docker compose -f docker-compose.yml up --build
```

MongoDB в compose запускается с root-аутентификацией и проброшена только на `127.0.0.1`;
порты приложения также опубликованы только на `127.0.0.1`. В production TLS/HTTPS
терминируется на reverse proxy или ingress перед приложением (наружу публикуются только
443/80, порты приложения остаются во внутренней сети); при работе за доверенным прокси
включается `TRUST_PROXY=true` (в compose по умолчанию `false`).

### Переменные окружения

См. `lab24/.env.example`: `MONGODB_URI`, `MONGODB_DB`, `PORT`, `WS_PORT`, `JWT_SECRET`,
`JWT_REFRESH_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_TTL`, `CACHE_TTL_MS`,
`RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`, `CORS_ORIGINS`, `TRUST_PROXY`, `AUTO_SEED`,
`LOG_FORMAT`, `UPLOADS_DIR`. В `NODE_ENV=production` отсутствие `JWT_SECRET` или
`JWT_REFRESH_SECRET` приводит к ошибке запуска.
