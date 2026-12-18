const { printAuthor } = require('../../lib/author');
const { GROUP_NAME } = require('../../lib/mongo');
const { connectDatabase } = require('../src/db');
const { createLogger } = require('../src/logger');
const User = require('../src/models/user');
const { buildSeedDocuments } = require('../src/seed');

async function main() {
  const count = Number(process.argv[2] || process.env.AUTO_SEED || 40);
  printAuthor();
  const logger = createLogger({ format: 'pretty' });
  const database = await connectDatabase();
  User.useDatabase(database.db, logger, database.client);
  await User.ensureIndexes(database.db);
  logger.info(`MongoDB подключена (${GROUP_NAME})`);

  await User.users.deleteMany({
    email: { $in: ['admin@example.com', 'moderator@example.com'] },
  });
  await User.users.deleteMany({ email: /^user\d+@example\.com$/ });

  const documents = await buildSeedDocuments(count, 10);
  const result = await User.users.insertMany(documents, { ordered: false });
  logger.info(`Сид завершен: добавлено ${result.insertedCount} пользователей`);
  logger.info(
    'Демо-аккаунты: admin@example.com / admin123 (admin), user1@example.com / user123 (user)',
  );

  await database.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
