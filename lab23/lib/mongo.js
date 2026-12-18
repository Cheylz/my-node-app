const path = require('node:path');
const { MongoClient } = require('mongodb');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const DEFAULT_DB = process.env.MONGODB_DB || 'bbmo_01_23';

function maskUri(uri) {
  return uri.replace(/(mongodb(?:\+srv)?:\/\/[^:/@]+):[^@]*@/, '$1:****@');
}

async function startMemoryMongo() {
  const { MongoMemoryReplSet } = require('mongodb-memory-server');
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  return {
    uri: replSet.getUri(),
    stop: () => replSet.stop(),
  };
}

async function probe(uri, dbName) {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 2000 });
  try {
    await client.connect();
    await client.db(dbName).command({ ping: 1 });
    return true;
  } catch (error) {
    return false;
  } finally {
    await client.close().catch(() => {});
  }
}

async function resolveUri({ dbName = DEFAULT_DB, verbose = true } = {}) {
  const externalUri = process.env.MONGODB_URI;
  if (externalUri && (await probe(externalUri, dbName))) {
    if (verbose) {
      console.log(`  Источник: внешний сервер ${maskUri(externalUri)}`);
    }
    return { uri: externalUri, mode: 'external', stop: async () => {} };
  }
  if (externalUri && verbose) {
    console.log('  Внешний MongoDB недоступен, запускаю встроенный реплика-сет');
  }
  const memory = await startMemoryMongo();
  if (verbose) {
    console.log(`  Источник: встроенный MongoDB ${maskUri(memory.uri)}`);
  }
  return { uri: memory.uri, mode: 'memory', stop: memory.stop };
}

async function openDatabase(options = {}) {
  const dbName = options.dbName || DEFAULT_DB;
  const source = await resolveUri({ dbName, verbose: options.verbose });
  const client = new MongoClient(source.uri, {
    serverSelectionTimeoutMS: 10000,
    ...(options.clientOptions || {}),
  });
  await client.connect();
  const db = client.db(dbName);
  return {
    client,
    db,
    uri: source.uri,
    mode: source.mode,
    async close() {
      await client.close().catch(() => {});
      await source.stop();
    },
  };
}

module.exports = { DEFAULT_DB, maskUri, resolveUri, openDatabase, startMemoryMongo };
