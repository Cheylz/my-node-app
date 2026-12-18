const { GROUP_NAME } = require('../../../lib/mongo');

function ref(schema) {
  return { $ref: `#/components/schemas/${schema}` };
}

function jsonContent(schema, example) {
  const content = {
    'application/json': {
      schema,
    },
  };
  if (example !== undefined) {
    content['application/json'].example = example;
  }
  return content;
}

function errorResponse(description) {
  return {
    description,
    content: jsonContent(ref('Error')),
  };
}

function buildOpenApiSpec({ port = 3005, version = '1.0.0' } = {}) {
  const bearer = [{ bearerAuth: [] }];

  return {
    openapi: '3.0.3',
    info: {
      title: 'Users REST API (MongoDB + Koa.js)',
      version,
      description:
        'Лабораторная работа 24, задание 5. Группа: 478  Студент: Мандрыкин Никита. ' +
        `Коллекция пользователей группы ${GROUP_NAME}.`,
      contact: {
        name: 'Мандрыкин Никита (группа 478)',
      },
    },
    servers: [
      {
        url: `http://localhost:${port}`,
        description: 'Локальный сервер',
      },
    ],
    tags: [
      { name: 'System', description: 'Мониторинг и служебные эндпоинты' },
      { name: 'Auth', description: 'Регистрация, вход, обновление и отзыв токенов' },
      { name: 'Users', description: 'CRUD, поиск, статистика, экспорт и импорт пользователей' },
      { name: 'Admin', description: 'Административные операции' },
    ],
    paths: {
      '/health': {
        get: {
          tags: ['System'],
          summary: 'Проверка работоспособности',
          responses: {
            200: {
              description: 'Сервис запущен',
              content: jsonContent(ref('Health'), {
                status: 'ok',
                uptime: 3600,
                db: 'connected',
              }),
            },
            503: errorResponse('Сервис недоступен'),
          },
        },
      },
      '/ready': {
        get: {
          tags: ['System'],
          summary: 'Готовность сервиса и подключение к БД',
          responses: {
            200: {
              description: 'Сервис готов принимать трафик',
              content: jsonContent(ref('Readiness')),
            },
            503: errorResponse('Сервис не готов'),
          },
        },
      },
      '/metrics': {
        get: {
          tags: ['System'],
          summary: 'Prometheus-метрики',
          responses: {
            200: {
              description: 'Метрики в текстовом формате Prometheus',
              content: {
                'text/plain': {
                  schema: { type: 'string' },
                },
              },
            },
          },
        },
      },
      '/api-docs': {
        get: {
          tags: ['System'],
          summary: 'Swagger UI',
          responses: {
            200: {
              description: 'HTML-страница интерактивной документации',
              content: { 'text/html': { schema: { type: 'string' } } },
            },
          },
        },
      },
      '/api-docs/openapi.json': {
        get: {
          tags: ['System'],
          summary: 'OpenAPI-спецификация',
          responses: {
            200: {
              description: 'Спецификация OpenAPI 3.0',
              content: jsonContent({ type: 'object' }),
            },
          },
        },
      },
      '/api/auth/register': {
        post: {
          tags: ['Auth'],
          summary: 'Регистрация пользователя',
          requestBody: {
            required: true,
            content: jsonContent(ref('RegisterInput')),
          },
          responses: {
            201: {
              description: 'Пользователь зарегистрирован',
              content: jsonContent(ref('AuthPayload')),
            },
            400: errorResponse('Ошибка валидации'),
            409: errorResponse('Email уже существует'),
          },
        },
      },
      '/api/auth/login': {
        post: {
          tags: ['Auth'],
          summary: 'Вход по email и паролю',
          requestBody: {
            required: true,
            content: jsonContent(ref('LoginInput')),
          },
          responses: {
            200: {
              description: 'JWT access и refresh токены',
              content: jsonContent(ref('Tokens')),
            },
            400: errorResponse('Ошибка валидации'),
            401: errorResponse('Неверные учетные данные'),
            429: errorResponse('Превышен лимит запросов'),
          },
        },
      },
      '/api/auth/refresh': {
        post: {
          tags: ['Auth'],
          summary: 'Обновление access-токена',
          requestBody: {
            required: true,
            content: jsonContent(ref('RefreshInput')),
          },
          responses: {
            200: {
              description: 'Новая пара токенов',
              content: jsonContent(ref('Tokens')),
            },
            401: errorResponse('Недействительный refresh-токен'),
          },
        },
      },
      '/api/auth/logout': {
        post: {
          tags: ['Auth'],
          summary: 'Выход и отзыв refresh-токена',
          requestBody: {
            required: true,
            content: jsonContent(ref('RefreshInput')),
          },
          responses: {
            200: {
              description: 'Токен отозван',
              content: jsonContent({
                type: 'object',
                properties: { data: { type: 'object', properties: { loggedOut: { type: 'boolean' } } } },
              }),
            },
          },
        },
      },
      '/api/users': {
        get: {
          tags: ['Users'],
          summary: 'Список пользователей с пагинацией, фильтрами и сортировкой',
          parameters: [
            { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
            {
              name: 'limit',
              in: 'query',
              schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
            },
            { name: 'group_name', in: 'query', schema: { type: 'string', example: GROUP_NAME } },
            { name: 'course', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 4 } },
            { name: 'age_min', in: 'query', schema: { type: 'integer', minimum: 16, maximum: 100 } },
            { name: 'age_max', in: 'query', schema: { type: 'integer', minimum: 16, maximum: 100 } },
            {
              name: 'sort',
              in: 'query',
              schema: { type: 'string', default: '-created_at' },
            },
            { name: 'search', in: 'query', schema: { type: 'string', minLength: 2 } },
          ],
          responses: {
            200: {
              description: 'Постраничный список пользователей',
              content: jsonContent(ref('UserList')),
            },
            400: errorResponse('Ошибка валидации параметров'),
          },
        },
        post: {
          tags: ['Users'],
          summary: 'Создание пользователя',
          security: bearer,
          requestBody: {
            required: true,
            content: jsonContent(ref('UserInput')),
          },
          responses: {
            201: {
              description: 'Пользователь создан',
              content: jsonContent({
                type: 'object',
                properties: { data: ref('User') },
              }),
            },
            400: errorResponse('Ошибка валидации'),
            401: errorResponse('Требуется авторизация'),
            409: errorResponse('Email уже существует'),
          },
        },
      },
      '/api/users/search': {
        get: {
          tags: ['Users'],
          summary: 'Полнотекстовый поиск по имени и email',
          parameters: [
            { name: 'q', in: 'query', required: true, schema: { type: 'string', minLength: 2 } },
            {
              name: 'limit',
              in: 'query',
              schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
            },
          ],
          responses: {
            200: {
              description: 'Найденные пользователи с оценкой релевантности',
              content: jsonContent({
                type: 'object',
                properties: {
                  found: { type: 'integer' },
                  data: { type: 'array', items: ref('User') },
                },
              }),
            },
            400: errorResponse('Ошибка валидации'),
          },
        },
      },
      '/api/users/stats': {
        get: {
          tags: ['Users'],
          summary: 'Агрегированная статистика',
          responses: {
            200: {
              description: 'Статистика по пользователям',
              content: jsonContent(ref('Stats')),
            },
          },
        },
      },
      '/api/users/export': {
        get: {
          tags: ['Users'],
          summary: 'Экспорт пользователей в CSV или JSON',
          parameters: [
            { name: 'format', in: 'query', schema: { type: 'string', enum: ['csv', 'json'], default: 'csv' } },
            { name: 'group_name', in: 'query', schema: { type: 'string' } },
            { name: 'course', in: 'query', schema: { type: 'integer' } },
            { name: 'sort', in: 'query', schema: { type: 'string' } },
          ],
          responses: {
            200: {
              description: 'Файл экспорта',
              content: {
                'text/csv': { schema: { type: 'string' } },
                'application/json': { schema: ref('ExportResult') },
              },
            },
            400: errorResponse('Ошибка валидации'),
          },
        },
      },
      '/api/users/import': {
        post: {
          tags: ['Users'],
          summary: 'Импорт пользователей из JSON',
          security: bearer,
          requestBody: {
            required: true,
            content: jsonContent(ref('ImportInput')),
          },
          responses: {
            201: {
              description: 'Пользователи импортированы',
              content: jsonContent({
                type: 'object',
                properties: {
                  imported: { type: 'integer' },
                  total: { type: 'integer' },
                },
              }),
            },
            400: errorResponse('Ошибка валидации'),
            401: errorResponse('Требуется авторизация'),
            403: errorResponse('Недостаточно прав'),
            409: errorResponse('Email уже существует'),
          },
        },
      },
      '/api/users/{id}': {
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string', example: '665f1f77bcf86cd799439011' } },
        ],
        get: {
          tags: ['Users'],
          summary: 'Пользователь по идентификатору',
          responses: {
            200: {
              description: 'Данные пользователя',
              content: jsonContent({ type: 'object', properties: { data: ref('User') } }),
            },
            404: errorResponse('Пользователь не найден'),
          },
        },
        put: {
          tags: ['Users'],
          summary: 'Обновление пользователя',
          security: bearer,
          requestBody: {
            required: true,
            content: jsonContent(ref('UserUpdate')),
          },
          responses: {
            200: {
              description: 'Пользователь обновлен',
              content: jsonContent({ type: 'object', properties: { data: ref('User') } }),
            },
            400: errorResponse('Ошибка валидации'),
            401: errorResponse('Требуется авторизация'),
            403: errorResponse('Недостаточно прав'),
            404: errorResponse('Пользователь не найден'),
            409: errorResponse('Email уже существует'),
          },
        },
        delete: {
          tags: ['Users'],
          summary: 'Мягкое удаление пользователя (soft delete)',
          security: bearer,
          responses: {
            200: {
              description: 'Пользователь помечен как удаленный',
              content: jsonContent({
                type: 'object',
                properties: {
                  data: {
                    type: 'object',
                    properties: { id: { type: 'string' }, deleted: { type: 'boolean' } },
                  },
                },
              }),
            },
            401: errorResponse('Требуется авторизация'),
            403: errorResponse('Недостаточно прав'),
            404: errorResponse('Пользователь не найден'),
          },
        },
      },
      '/api/users/{id}/avatar': {
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
        ],
        post: {
          tags: ['Users'],
          summary: 'Загрузка аватара пользователя (multipart/form-data)',
          security: bearer,
          requestBody: {
            required: true,
            content: {
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  properties: {
                    avatar: { type: 'string', format: 'binary' },
                  },
                },
              },
            },
          },
          responses: {
            200: {
              description: 'Аватар загружен',
              content: jsonContent({ type: 'object', properties: { data: ref('User') } }),
            },
            400: errorResponse('Файл не передан или неверный формат'),
            401: errorResponse('Требуется авторизация'),
            403: errorResponse('Недостаточно прав'),
            404: errorResponse('Пользователь не найден'),
          },
        },
      },
      '/api/admin/users': {
        get: {
          tags: ['Admin'],
          summary: 'Список пользователей для администратора',
          security: bearer,
          parameters: [
            { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 } },
          ],
          responses: {
            200: {
              description: 'Постраничный список пользователей',
              content: jsonContent(ref('UserList')),
            },
            401: errorResponse('Требуется авторизация'),
            403: errorResponse('Требуется роль admin'),
          },
        },
      },
    },
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: {
        User: {
          type: 'object',
          properties: {
            _id: { type: 'string', example: '665f1f77bcf86cd799439011' },
            name: { type: 'string', example: 'Иван Иванов' },
            email: { type: 'string', format: 'email', example: 'ivan@example.com' },
            group_name: { type: 'string', example: GROUP_NAME },
            age: { type: 'integer', minimum: 16, maximum: 100, example: 20 },
            course: { type: 'integer', minimum: 1, maximum: 4, example: 2 },
            role: { type: 'string', enum: ['user', 'admin', 'moderator'], example: 'user' },
            avatar: { type: 'string', nullable: true, example: null },
            created_at: { type: 'string', format: 'date-time' },
            updated_at: { type: 'string', format: 'date-time' },
            deleted_at: { type: 'string', format: 'date-time', nullable: true },
          },
        },
        UserInput: {
          type: 'object',
          required: ['name', 'email', 'group_name', 'age'],
          properties: {
            name: { type: 'string', minLength: 2, maxLength: 100, example: 'Петр Сидоров' },
            email: { type: 'string', format: 'email', example: 'petr@example.com' },
            group_name: { type: 'string', pattern: '^ББМО-\\d{2}-\\d{2}$', example: GROUP_NAME },
            age: { type: 'integer', minimum: 16, maximum: 100, example: 21 },
            course: { type: 'integer', minimum: 1, maximum: 4, example: 2 },
            password: { type: 'string', minLength: 6, maxLength: 128 },
          },
        },
        UserUpdate: {
          type: 'object',
          minProperties: 1,
          properties: {
            name: { type: 'string', minLength: 2, maxLength: 100 },
            email: { type: 'string', format: 'email' },
            group_name: { type: 'string', example: GROUP_NAME },
            age: { type: 'integer', minimum: 16, maximum: 100 },
            course: { type: 'integer', minimum: 1, maximum: 4 },
            password: { type: 'string', minLength: 6, maxLength: 128 },
          },
        },
        RegisterInput: {
          type: 'object',
          required: ['name', 'email', 'password'],
          properties: {
            name: { type: 'string', example: 'Новый Пользователь' },
            email: { type: 'string', format: 'email', example: 'new.user@example.com' },
            password: { type: 'string', minLength: 6, example: 'secret123' },
            group_name: { type: 'string', example: GROUP_NAME },
            age: { type: 'integer', example: 18 },
            course: { type: 'integer', example: 1 },
          },
        },
        LoginInput: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email', example: 'admin@example.com' },
            password: { type: 'string', example: 'admin123' },
          },
        },
        RefreshInput: {
          type: 'object',
          required: ['refreshToken'],
          properties: {
            refreshToken: { type: 'string' },
          },
        },
        ImportInput: {
          type: 'object',
          required: ['users'],
          properties: {
            users: {
              type: 'array',
              minItems: 1,
              maxItems: 1000,
              items: ref('UserInput'),
            },
          },
        },
        Tokens: {
          type: 'object',
          properties: {
            accessToken: { type: 'string' },
            refreshToken: { type: 'string' },
            expiresIn: { type: 'integer', example: 900 },
          },
        },
        AuthPayload: {
          allOf: [
            {
              type: 'object',
              properties: {
                data: {
                  type: 'object',
                  properties: {
                    userId: { type: 'string' },
                    name: { type: 'string' },
                    email: { type: 'string' },
                    role: { type: 'string' },
                  },
                },
              },
            },
            ref('Tokens'),
          ],
        },
        UserList: {
          type: 'object',
          properties: {
            data: { type: 'array', items: ref('User') },
            pagination: {
              type: 'object',
              properties: {
                total: { type: 'integer' },
                page: { type: 'integer' },
                limit: { type: 'integer' },
                pages: { type: 'integer' },
              },
            },
          },
        },
        Stats: {
          type: 'object',
          properties: {
            total: { type: 'integer' },
            averageAge: { type: 'number' },
            byGroup: { type: 'object', additionalProperties: { type: 'integer' } },
            byCourse: { type: 'object', additionalProperties: { type: 'integer' } },
          },
        },
        ExportResult: {
          type: 'object',
          properties: {
            total: { type: 'integer' },
            data: { type: 'array', items: ref('User') },
          },
        },
        Health: {
          type: 'object',
          properties: {
            status: { type: 'string', example: 'ok' },
            uptime: { type: 'integer', example: 3600 },
            db: { type: 'string', example: 'connected' },
          },
        },
        Readiness: {
          type: 'object',
          properties: {
            status: { type: 'string', example: 'ready' },
            db: { type: 'string', example: 'connected' },
            version: { type: 'string', example: '1.0.0' },
            service: { type: 'string', example: 'lab24-users-api' },
            collections: {
              type: 'array',
              items: { type: 'string' },
              example: ['users'],
            },
            cache: {
              type: 'object',
              properties: {
                size: { type: 'integer' },
                hits: { type: 'integer' },
                misses: { type: 'integer' },
                sets: { type: 'integer' },
                hitRate: { type: 'number' },
              },
            },
          },
        },
        Error: {
          type: 'object',
          properties: {
            error: { type: 'string' },
            status: { type: 'integer' },
            details: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  field: { type: 'string' },
                  message: { type: 'string' },
                },
              },
            },
          },
        },
      },
    },
  };
}

function swaggerHtml({ title = 'Users REST API' } = {}) {
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} - Swagger UI</title>
  <link rel="stylesheet" href="/api-docs/swagger-ui.css" />
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="/api-docs/swagger-ui-bundle.js"></script>
  <script src="/api-docs/swagger-ui-standalone-preset.js"></script>
  <script>
    window.onload = function () {
      window.ui = SwaggerUIBundle({
        url: '/api-docs/openapi.json',
        dom_id: '#swagger-ui',
        presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
        layout: 'StandaloneLayout',
        deepLinking: true,
      });
    };
  </script>
</body>
</html>`;
}

module.exports = { buildOpenApiSpec, swaggerHtml };
