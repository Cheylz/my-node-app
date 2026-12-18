const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { printAuthor } = require('./lib/author');
const { openDatabase, DEFAULT_DB } = require('./lib/mongo');
const { printDoc, printDocs } = require('./lib/format');
const ui = require('./lib/ui');

const STREAM_DOCS = Number(process.env.STREAM_DOCS || 200000);
const BATCH_SIZE = 1000;
const INSERT_BATCH = 5000;

const FIRST_NAMES = [
  'Иван',
  'Мария',
  'Петр',
  'Анна',
  'Олег',
  'Елена',
  'Дмитрий',
  'Наталья',
  'Сергей',
  'Ольга',
];
const LAST_NAMES = [
  'Иванов',
  'Петров',
  'Сидоров',
  'Смирнов',
  'Кузнецов',
  'Волков',
  'Соколов',
  'Морозов',
  'Лебедев',
  'Новиков',
];
const GROUPS = ['ББМО-01-23', 'ББМО-02-23', 'ББМО-03-23'];

function createRandom(seedValue) {
  let seed = seedValue;
  return () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
}

function makeDocument(index, random) {
  const firstName = FIRST_NAMES[Math.floor(random() * FIRST_NAMES.length)];
  const lastName = LAST_NAMES[Math.floor(random() * LAST_NAMES.length)];
  return {
    name: `${firstName} ${lastName}`,
    email: `student${index}@example.com`,
    group_name: GROUPS[Math.floor(random() * GROUPS.length)],
    course: 1 + Math.floor(random() * 4),
    grade: Number((2 + random() * 3).toFixed(2)),
    created_at: new Date(Date.UTC(2024, 0, 1) + Math.floor(random() * 31536000000)),
  };
}

async function seed(students, groups) {
  const random = createRandom(42);
  await groups.insertMany([
    { group_name: 'ББМО-01-23', curator: 'Иванов И.И.', faculty: 'Безопасность' },
    { group_name: 'ББМО-02-23', curator: 'Петрова М.С.', faculty: 'Безопасность' },
    { group_name: 'ББМО-03-23', curator: 'Сидоров П.А.', faculty: 'Информатика' },
  ]);

  const startedAt = Date.now();
  let total = 0;
  const batch = [];
  for (let index = 0; index < STREAM_DOCS; index += 1) {
    batch.push(makeDocument(index, random));
    if (batch.length === INSERT_BATCH) {
      await students.insertMany(batch.splice(0));
      total += INSERT_BATCH;
      process.stdout.write(`\r  Сгенерировано документов: ${total}`);
    }
  }
  if (batch.length > 0) {
    await students.insertMany(batch);
    total += batch.length;
  }
  process.stdout.write(`\r  Сгенерировано документов: ${total}\n`);
  ui.ok(`Вставка ${total} документов за ${((Date.now() - startedAt) / 1000).toFixed(1)} с`);
}

async function demoCursors(students) {
  ui.section('Курсоры');
  const startedAt = Date.now();
  let heapPeak = 0;
  let count = 0;
  const cursor = students.find({ grade: { $gte: 4 } }).batchSize(BATCH_SIZE);
  for await (const document of cursor) {
    count += 1;
    if (count % 5000 === 0) {
      heapPeak = Math.max(heapPeak, process.memoryUsage().heapUsed);
      void document;
    }
  }
  ui.ok(
    `for await + batchSize(${BATCH_SIZE}): ${count} документов за ${((Date.now() - startedAt) / 1000).toFixed(2)} с`,
  );
  ui.info(`Пик памяти: ${ui.bytes(heapPeak)}`);

  const nextCursor = students.find({ group_name: 'ББМО-01-23' }).batchSize(5);
  const first = await nextCursor.next();
  const second = await nextCursor.next();
  await nextCursor.close();
  ui.info(`cursor.next() по одному: ${first.name}; ${second.name}`);

  const before = process.memoryUsage().heapUsed;
  const startedArrayAt = Date.now();
  const array = await students.find().toArray();
  const after = process.memoryUsage().heapUsed;
  ui.info(
    `toArray(): ${array.length} документов за ${((Date.now() - startedArrayAt) / 1000).toFixed(2)} с, куча +${ui.bytes(Math.max(0, after - before))}`,
  );

  const oom = spawnSync(
    process.execPath,
    ['--max-old-space-size=64', path.join(__dirname, 'mongodb-toarray.js'), process.env.__TEST_URI, DEFAULT_DB],
    { encoding: 'utf8' },
  );
  if (oom.status !== 0) {
    ui.fail('toArray() в процессе с ограничением heap 64 МБ: JavaScript heap out of memory');
    const line = `${oom.stderr || ''}`
      .split('\n')
      .find((text) => /heap out of memory|Reached heap limit/i.test(text));
    if (line) {
      ui.info(line.trim());
    }
  } else {
    ui.info(`toArray() в процессе с ограничением heap 64 МБ: ${oom.stdout.trim()}`);
  }
}

async function demoAggregations(students) {
  ui.section('Агрегации');
  console.log('  Средний балл по группам:');
  const avgByGroup = await students
    .aggregate([
      { $group: { _id: '$group_name', avgGrade: { $avg: '$grade' }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ])
    .toArray();
  for (const row of avgByGroup) {
    ui.item(`${row._id}: средний балл ${row.avgGrade.toFixed(2)}, студентов ${row.count}`);
  }

  console.log('  Количество по курсам:');
  const byCourse = await students
    .aggregate([
      { $group: { _id: '$course', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ])
    .toArray();
  for (const row of byCourse) {
    ui.item(`${row._id} курс: ${row.count}`);
  }

  console.log('  Топ-10 студентов по оценке:');
  const top = await students
    .aggregate([
      { $sort: { grade: -1 } },
      { $limit: 10 },
      { $project: { _id: 0, name: 1, group_name: 1, grade: 1 } },
    ])
    .toArray();
  printDocs(top);

  console.log('  $lookup (JOIN с groups):');
  const joined = await students
    .aggregate([
      {
        $group: {
          _id: '$group_name',
          students: { $sum: 1 },
          avgGrade: { $avg: '$grade' },
        },
      },
      {
        $lookup: {
          from: 'groups',
          localField: '_id',
          foreignField: 'group_name',
          as: 'group',
        },
      },
      { $unwind: '$group' },
      {
        $project: {
          _id: 0,
          group_name: '$_id',
          students: 1,
          avgGrade: { $round: ['$avgGrade', 2] },
          curator: '$group.curator',
          faculty: '$group.faculty',
        },
      },
      { $sort: { group_name: 1 } },
    ])
    .toArray();
  printDocs(joined);
}

async function demoIndexes(db, students) {
  ui.section('Индексы');
  let indexes = await students.indexes();
  for (const index of indexes) {
    if (index.name !== '_id_') {
      await students.dropIndex(index.name);
    }
  }
  indexes = await students.indexes();

  const filter = { group_name: 'ББМО-02-23', grade: { $gte: 4.8 } };
  const withoutIndex = await students.find(filter).explain('executionStats');
  ui.info(
    `explain без индекса: executionTimeMillis=${withoutIndex.executionStats.executionTimeMillis}, totalDocsExamined=${withoutIndex.executionStats.totalDocsExamined}, stage=${withoutIndex.executionStats.executionStages.stage}`,
  );

  await students.createIndex({ group_name: 1 });
  ui.ok('Создан индекс: group_name_1');
  await students.createIndex({ group_name: 1, grade: -1 });
  ui.ok('Создан составной индекс: group_name_1_grade_-1');
  await students.createIndex({ email: 1 }, { unique: true });
  ui.ok('Создан уникальный индекс: email_1');

  const withIndex = await students.find(filter).explain('executionStats');
  ui.info(
    `explain с индексом: executionTimeMillis=${withIndex.executionStats.executionTimeMillis}, totalDocsExamined=${withIndex.executionStats.totalDocsExamined}, totalKeysExamined=${withIndex.executionStats.totalKeysExamined}, stage=${withIndex.executionStats.executionStages.stage}`,
  );
  const speedup = (
    withoutIndex.executionStats.executionTimeMillis /
    Math.max(1, withIndex.executionStats.executionTimeMillis)
  ).toFixed(1);
  ui.ok(`Ускорение: в ${speedup} раз`);

  const duplicate = await students
    .insertOne({
      name: 'Дубликат',
      email: 'student1@example.com',
      group_name: 'ББМО-01-23',
      course: 1,
      grade: 4,
    })
    .then(() => null)
    .catch((error) => error);
  if (duplicate) {
    ui.ok(`Уникальный индекс работает: ${duplicate.codeName || duplicate.message}`);
  }
}

async function demoTextSearch(students) {
  ui.section('Текстовый поиск');
  await students.createIndex({ name: 'text' });
  ui.ok('Создан текстовый индекс: name_text');

  const found = await students
    .find(
      { $text: { $search: 'Иван' } },
      { projection: { name: 1, group_name: 1, grade: 1, score: { $meta: 'textScore' } } },
    )
    .sort({ score: { $meta: 'textScore' } })
    .limit(10)
    .toArray();
  const total = await students.countDocuments({ $text: { $search: 'Иван' } });
  console.log(`  find({ $text: { $search: "Иван" } }): найдено ${total}`);
  if (found.length > 0) {
    ui.info(
      `Топ-1: score=${found[0].score.toFixed(2)}, name="${found[0].name}", group=${found[0].group_name}`,
    );
    console.log('  Топ-10:');
    printDocs(found);
  }
}

async function main() {
  printAuthor();
  const database = await openDatabase();
  const { db } = database;
  process.env.__TEST_URI = database.uri;
  const students = db.collection('students');
  const groups = db.collection('groups');
  await students.drop().catch(() => {});
  await groups.drop().catch(() => {});

  ui.section('Подготовка данных');
  ui.info(`Целевой объём: ${STREAM_DOCS} документов`);
  await seed(students, groups);

  await demoCursors(students);
  await demoAggregations(students);
  await demoIndexes(db, students);
  await demoTextSearch(students);

  try {
    await database.close();
  } catch (error) {
    ui.fail(`Ошибка закрытия: ${error.message}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
