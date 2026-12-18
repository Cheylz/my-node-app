const { openDatabase, GROUP_NAME, DEFAULT_DB } = require('../lib/mongo');

async function connectDatabase(options = {}) {
  const database = await openDatabase({
    dbName: options.dbName || DEFAULT_DB,
    verbose: false,
  });
  await database.db.collection('users').createIndex({ email: 1 }, { unique: true });
  return database;
}

function dbMiddleware(db) {
  return async (ctx, next) => {
    ctx.db = db;
    await next();
  };
}

const seedUsers = [
  {
    name: 'Иван Иванов',
    email: 'ivan@example.com',
    group_name: GROUP_NAME,
    age: 20,
    course: 2,
  },
  {
    name: 'Мария Петрова',
    email: 'maria@example.com',
    group_name: GROUP_NAME,
    age: 19,
    course: 1,
  },
];

async function seedIfEmpty(db) {
  const users = db.collection('users');
  if ((await users.countDocuments()) > 0) {
    return 0;
  }
  const now = new Date();
  const result = await users.insertMany(
    seedUsers.map((user) => ({ ...user, created_at: now, updated_at: now })),
  );
  return result.insertedCount;
}

module.exports = { connectDatabase, dbMiddleware, seedIfEmpty, GROUP_NAME };
