const { MongoClient } = require('mongodb');
const ui = require('./lib/ui');

async function main() {
  const [uri, dbName] = process.argv.slice(2);
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  const startedAt = Date.now();
  const students = client.db(dbName).collection('students');
  const documents = await students.find().toArray();
  const heap = process.memoryUsage().heapUsed;
  ui.info(
    `toArray загрузил ${documents.length} документов за ${Date.now() - startedAt} мс, heap=${ui.bytes(heap)}`,
  );
  await client.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
