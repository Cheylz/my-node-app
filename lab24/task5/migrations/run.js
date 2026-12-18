const fs = require('node:fs');
const path = require('node:path');
const { printAuthor } = require('../../lib/author');
const { connectDatabase } = require('../src/db');

async function main() {
  printAuthor();
  const database = await connectDatabase();
  const applied = database.db.collection('migrations');
  const files = fs
    .readdirSync(__dirname)
    .filter((file) => /^\d+.*\.js$/.test(file))
    .sort();

  for (const file of files) {
    const migration = require(path.join(__dirname, file));
    const existing = await applied.findOne({ _id: migration.id });
    if (existing) {
      console.log(`[SKIP] ${migration.id}`);
      continue;
    }
    await migration.up(database.db);
    await applied.insertOne({ _id: migration.id, appliedAt: new Date() });
    console.log(`[OK] ${migration.id}`);
  }

  await database.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
