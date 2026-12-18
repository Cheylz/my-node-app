const { MongoClient } = require('mongodb');
const { printAuthor } = require('./lib/author');
const { resolveUri, DEFAULT_DB, maskUri } = require('./lib/mongo');
const ui = require('./lib/ui');

const HEARTBEAT_LIMIT = 3;
const BAD_URI = 'mongodb://student:wrong-password@127.0.0.1:27017/bbmo_01_23';

function watchHeartbeats(client) {
  let successCount = 0;
  let finish = () => {};

  const done = new Promise((resolve) => {
    finish = resolve;
  });

  client.on('serverHeartbeatSucceeded', (event) => {
    successCount += 1;
    console.log(
      `  [HEARTBEAT] Успешно: ${new Date().toISOString()} (${event.duration} мс)`,
    );
    if (successCount >= HEARTBEAT_LIMIT) {
      finish();
    }
  });

  client.on('serverHeartbeatFailed', (event) => {
    console.log(
      `  [HEARTBEAT] Ошибка: ${new Date().toISOString()} (${event.failure.message})`,
    );
  });

  client.on('serverDescriptionChanged', (event) => {
    console.log(
      `  [TOPOLOGY] ${event.previousDescription.type} -> ${event.newDescription.type}`,
    );
  });

  return Promise.race([
    done,
    new Promise((resolve) => setTimeout(resolve, 10000)),
  ]);
}

async function showServerInfo(client, db) {
  const buildInfo = await db.admin().command({ buildInfo: 1 });
  ui.section('Информация о сервере');
  ui.ok(`Версия MongoDB: ${buildInfo.version}`);
  ui.info(`База данных: ${DEFAULT_DB}`);

  const databases = await db.admin().listDatabases();
  console.log('  Список БД:');
  for (const database of databases.databases) {
    ui.item(database.name);
  }

  const collections = await db.listCollections().toArray();
  console.log(`  Коллекции в ${DEFAULT_DB}:`);
  if (collections.length === 0) {
    ui.info('(пусто, база создана лениво)');
  } else {
    for (const collection of collections) {
      ui.item(collection.name);
    }
  }
}

async function main() {
  printAuthor();
  ui.section('Подключение к MongoDB');

  const source = await resolveUri({ dbName: DEFAULT_DB });
  console.log(`  URI: ${maskUri(source.uri)}`);

  const client = new MongoClient(source.uri, {
    serverSelectionTimeoutMS: 5000,
    maxPoolSize: 10,
    minPoolSize: 1,
    heartbeatFrequencyMS: 500,
  });

  const heartbeat = watchHeartbeats(client);

  try {
    await client.connect();
    ui.ok('Подключение установлено');

    const db = client.db(DEFAULT_DB);
    await db.command({ ping: 1 });
    ui.ok('ping: 1 выполнен');

    const serverStatus = await db.admin().command({ serverStatus: 1 });
    ui.info(`Пользователь: ${process.env.MONGODB_USER || 'student'}`);
    ui.info(`Uptime сервера: ${Math.round(serverStatus.uptime)} c`);
    ui.info('MongoClient держит пул соединений (maxPoolSize=10, minPoolSize=1)');

    await showServerInfo(client, db);

    ui.section('Heartbeat');
    await heartbeat;
    ui.ok('Соединение стабильно');
  } finally {
    await client.close();
    ui.section('Соединение');
    ui.info('Соединение закрыто');
  }

  ui.section('Ошибка подключения (неверный URI)');
  const badClient = new MongoClient(BAD_URI, { serverSelectionTimeoutMS: 1500 });
  try {
    await badClient.connect();
    await badClient.db(DEFAULT_DB).command({ ping: 1 });
    ui.fail('Ожидалась ошибка, но подключение прошло');
  } catch (error) {
    ui.fail(`Ожидаемая ошибка: ${error.name}`);
    ui.info(error.message.split('\n')[0]);
  } finally {
    await badClient.close().catch(() => {});
  }

  await source.stop();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
