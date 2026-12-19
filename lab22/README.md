# Лабораторная работа 22: SQL Server (SSMS) + Node.js

Группа: 478  Студент: Мандрыкин Никита

Проект переписан с MySQL (`mysql2`) на Microsoft SQL Server (`mssql`). Имена файлов `mysql-*.js` оставлены, чтобы команды из методички не менялись.

## Подготовка

1. В SSMS откройте `setup.sql` и выполните целиком (F5). Создаются база `bbmo_01_23`, вход и пользователь `student`.
2. Включите вход по логину и паролю: SSMS → ПКМ по серверу → Properties → Security → **SQL Server and Windows Authentication mode**, затем перезапустите службу SQL Server.
3. Включите TCP/IP: SQL Server Configuration Manager → SQL Server Network Configuration → Protocols → TCP/IP = Enabled, порт 1433, перезапуск службы.
4. `copy .env.example .env` и при необходимости поправьте значения.
   Для именованного экземпляра (`localhost\SQLEXPRESS`) укажите `DB_INSTANCE=SQLEXPRESS` (должна работать служба SQL Server Browser).
5. `npm install`

## Запуск

| Команда | Задание |
|---|---|
| `npm run env` | содержимое .env без пароля |
| `npm run task1` | подключение: одиночное и пул |
| `npm run task2` | CRUD и SQL-инъекция |
| `npm run task3` | ошибки, потоки, транзакции |
| `npm run task4` | StudentDAO |
| `npm run migrate` / `npm run migrate:rollback` | миграции |
| `npm start` | Koa-сервер на порту 3000 |

Файлы миграций содержат `GO`, их можно выполнять и прямо в SSMS; `service/lib/migrator.js` делит их на пакеты сам.
