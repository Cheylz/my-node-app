const { MongoClient } = require('mongodb');
const { printAuthor } = require('./lib/author');
const { openDatabase, DEFAULT_DB } = require('./lib/mongo');
const { printDoc, printDocs } = require('./lib/format');
const ui = require('./lib/ui');

function student(name, email, grade) {
  return {
    name,
    email,
    group_name: 'ББМО-01-23',
    course: 2,
    grade,
    created_at: new Date(),
  };
}

function summarizeChange(change) {
  if (change.operationType === 'insert') {
    return `{ name: "${change.fullDocument.name}", email: "${change.fullDocument.email}" }`;
  }
  if (change.operationType === 'update') {
    return `{ name: "${change.fullDocument.name}", grade: ${change.fullDocument.grade} }`;
  }
  if (change.operationType === 'delete') {
    return `{ _id: ObjectId("${change.documentKey._id.toHexString()}") }`;
  }
  return `{ _id: ObjectId("${change.documentKey._id.toHexString()}") }`;
}

async function showReplicaSet(db) {
  ui.section('Реплика-сет');
  const hello = await db.admin().command({ hello: 1 });
  ui.ok(`Реплика-сет: ${hello.setName || 'не используется'}`);
  ui.ok(`Primary: ${hello.primary || hello.me || 'localhost'}`);
  const status = await db.admin().command({ replSetGetStatus: 1 });
  const secondaries = status.members.filter((member) => member.stateStr !== 'PRIMARY');
  if (secondaries.length === 0) {
    ui.ok('Вторичные: нет (один узел)');
  } else {
    ui.info(`Вторичные: ${secondaries.map((member) => member.name).join(', ')}`);
  }
  ui.info('Транзакции доступны только на реплика-сете');
}

async function successfulTransaction(client, students) {
  ui.section('Транзакция (успех)');
  const session = client.startSession();
  try {
    console.log('  [SESSION] Начало');
    session.startTransaction();
    console.log('  [BEGIN] Транзакция начата');

    const ivan = await students.insertOne(student('Иван', 'ivan@example.com', 4.5), {
      session,
    });
    console.log(`  [INSERT] Студент 1: Иван (${ivan.insertedId.toHexString()})`);
    const maria = await students.insertOne(student('Мария', 'maria@example.com', 4.2), {
      session,
    });
    console.log(`  [INSERT] Студент 2: Мария (${maria.insertedId.toHexString()})`);

    const updated = await students.updateOne(
      { email: 'ivan@example.com' },
      { $set: { grade: 4.8 } },
      { session },
    );
    console.log(
      `  [UPDATE] Студент 1: grade=4.8 (modifiedCount=${updated.modifiedCount})`,
    );

    await session.commitTransaction();
    console.log('  [COMMIT] Транзакция зафиксирована');
  } catch (error) {
    await session.abortTransaction();
    ui.fail(`Транзакция прервана: ${error.message}`);
    throw error;
  } finally {
    await session.endSession();
  }

  const saved = await students.find().toArray();
  ui.ok(`Данные сохранены: студентов в БД = ${saved.length}`);
  printDocs(saved.map(({ name, email, grade }) => ({ name, email, grade })));
}

async function rolledBackTransaction(client, students) {
  ui.section('Транзакция (откат)');
  const session = client.startSession();
  try {
    session.startTransaction();
    console.log('  [BEGIN] Транзакция начата');

    await students.insertOne(student('Петр', 'petr@example.com', 4.0), { session });
    console.log('  [INSERT] Студент 3: Петр');

    try {
      await students.insertOne(student('Петр (дубликат)', 'ivan@example.com', 3.5), {
        session,
      });
      console.log('  [INSERT] Студент 3 (дубликат): вставлен');
    } catch (error) {
      console.log(`  [INSERT] Студент 3 (дубликат): ошибка ${error.code} (E11000 duplicate key)`);
      throw error;
    }

    await session.commitTransaction();
    console.log('  [COMMIT] Транзакция зафиксирована');
  } catch (error) {
    await session.abortTransaction();
    console.log('  [ABORT] Транзакция отменена');
  } finally {
    await session.endSession();
  }

  const total = await students.countDocuments();
  const petr = await students.findOne({ email: 'petr@example.com' });
  if (petr === null) {
    ui.ok('Данные не сохранены');
  } else {
    ui.fail('Петр остался в БД после отката');
  }
  ui.info(`Проверка: студентов в БД = ${total} (Петр не добавлен)`);
}

async function changeStreamDemo(students) {
  ui.section('Change Streams');
  const events = [];
  const stream = students.watch([], { fullDocument: 'updateLookup' });

  const reader = (async () => {
    for await (const change of stream) {
      events.push(change.operationType);
      console.log(`  [CHANGE] ${change.operationType}: ${summarizeChange(change)}`);
      if (events.length >= 3) {
        break;
      }
    }
  })();

  console.log('  [WATCH] Отслеживание коллекции students');
  await new Promise((resolve) => setTimeout(resolve, 400));

  await students.insertOne({
    name: 'Анна',
    email: 'anna@example.com',
    group_name: 'ББМО-01-23',
    course: 1,
    grade: 4.4,
    created_at: new Date(),
  });
  await students.updateOne({ email: 'anna@example.com' }, { $set: { grade: 5.0 } });
  await students.deleteOne({ email: 'anna@example.com' });

  await Promise.race([
    reader,
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
  await stream.close();
  console.log('  [WATCH] Stream закрыт');
  ui.ok(`Получено событий: ${events.length} (${events.join(', ')})`);
}

async function readPreferenceDemo(uri, dbName) {
  ui.section('Read Preference');
  const preferences = ['primary', 'primaryPreferred', 'secondaryPreferred', 'nearest'];
  for (const readPreference of preferences) {
    const client = new MongoClient(uri, {
      readPreference,
      serverSelectionTimeoutMS: 5000,
    });
    try {
      await client.connect();
      const startedAt = performance.now();
      const students = client.db(dbName).collection('students');
      await students.find({ group_name: 'ББМО-01-23' }).toArray();
      const elapsed = performance.now() - startedAt;
      console.log(`  ${readPreference.padEnd(20)} ${elapsed.toFixed(1)} мс`);
    } finally {
      await client.close().catch(() => {});
    }
  }
  ui.info('На одном узле все режимы читают с primary, в кластере чтение уходит на вторичные');
}

async function main() {
  printAuthor();
  const database = await openDatabase();
  const { db, client } = database;

  try {
    await showReplicaSet(db);

    const students = db.collection('students');
    await students.drop().catch(() => {});
    await students.createIndex({ email: 1 }, { unique: true });

    await successfulTransaction(client, students);
    await rolledBackTransaction(client, students);
    await changeStreamDemo(students);
    await readPreferenceDemo(database.uri, DEFAULT_DB);

    const finalDocument = await students.findOne({ email: 'ivan@example.com' });
    ui.section('Итог');
    console.log('  Документ Ивана после всех операций:');
    printDoc(finalDocument);
  } finally {
    await database.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
