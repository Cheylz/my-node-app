const { printAuthor } = require('./lib/author');
const { openDatabase, DEFAULT_DB } = require('./lib/mongo');
const { printDoc, printDocs, printIds } = require('./lib/format');
const ui = require('./lib/ui');

function seedDocument(name, email, groupName, course, grade) {
  return {
    name,
    email,
    group_name: groupName,
    course,
    grade,
    tags: [],
    created_at: new Date(),
  };
}

async function main() {
  printAuthor();
  const database = await openDatabase();
  const { db, client } = database;

  try {
    const students = db.collection('students');
    await students.drop().catch(() => {});
    await students.createIndex({ group_name: 1 });
    ui.info(`Коллекция students (${DEFAULT_DB}), индекс group_name_1 создан`);

    ui.section('INSERT');
    const first = await students.insertOne(
      seedDocument('Иван Иванов', 'ivan@example.com', 'ББМО-01-23', 2, 4.5),
    );
    ui.ok(`insertOne: insertedId=ObjectId("${first.insertedId.toHexString()}")`);

    const many = await students.insertMany([
      seedDocument('Мария Петрова', 'maria@example.com', 'ББМО-01-23', 2, 3.8),
      seedDocument('Петр Сидоров', 'petr@example.com', 'ББМО-01-23', 2, 2.4),
      seedDocument('Анна Смирнова', 'anna@example.com', 'ББМО-01-23', 1, 5.0),
    ]);
    ui.ok(`insertMany: вставлено ${Object.keys(many.insertedIds).length}`);
    console.log(`  insertedIds: ${printIds(many.insertedIds)}`);

    await students.insertMany([
      seedDocument('Олег Кузнецов', 'oleg@example.com', 'ББМО-01-23', 3, 4.1),
      seedDocument('Елена Волкова', 'elena@example.com', 'ББМО-01-23', 1, 2.2),
      seedDocument('Дмитрий Соколов', 'dmitry@example.com', 'ББМО-01-23', 4, 4.7),
      seedDocument('Наталья Морозова', 'natalia@example.com', 'ББМО-02-23', 2, 3.9),
      seedDocument('Сергей Лебедев', 'sergey@example.com', 'ББМО-02-23', 3, 4.3),
      seedDocument('Ольга Новикова', 'olga@example.com', 'ББМО-03-23', 1, 2.8),
    ]);
    ui.ok(`Всего документов: ${await students.countDocuments()}`);

    ui.section('SELECT');
    const all = await students.find().toArray();
    console.log(`  find({}) -> ${all.length} документов`);
    printDocs(all.slice(0, 3));

    const byGroup = await students.find({ group_name: 'ББМО-01-23' }).toArray();
    console.log(`  find({ group_name: "ББМО-01-23" }) -> ${byGroup.length}`);
    printDocs(byGroup.slice(0, 3));

    const sorted = await students.find().sort({ grade: -1 }).toArray();
    console.log('  sort({ grade: -1 }):');
    printDocs(
      sorted.map((s) => ({ name: s.name, group_name: s.group_name, grade: s.grade })),
    );

    const page = await students.find().sort({ grade: -1 }).skip(2).limit(3).toArray();
    console.log('  limit(3).skip(2):');
    printDocs(page.map((s) => ({ name: s.name, grade: s.grade })));

    const one = await students.findOne({ _id: first.insertedId });
    console.log('  findOne({ _id }):');
    printDoc(one);

    const projected = await students
      .find({}, { projection: { name: 1, grade: 1, _id: 0 } })
      .limit(3)
      .toArray();
    console.log('  проекция { name, grade, _id: 0 }:');
    printDocs(projected);
    console.log(
      `  полный документ: ${JSON.stringify(one).length} байт, проекция: ${JSON.stringify(projected[0]).length} байт`,
    );

    ui.section('UPDATE');
    const updateOne = await students.updateOne(
      { _id: first.insertedId },
      { $set: { grade: 5.0 }, $push: { tags: 'отличник' }, $unset: { legacy_flag: '' } },
    );
    ui.ok(
      `updateOne($set, $push, $unset): matchedCount=${updateOne.matchedCount}, modifiedCount=${updateOne.modifiedCount}`,
    );

    const updateMany = await students.updateMany(
      { group_name: 'ББМО-01-23' },
      { $inc: { course: 1 }, $set: { updated_at: new Date() } },
    );
    ui.ok(
      `updateMany(group_name=ББМО-01-23, $inc course+1): matchedCount=${updateMany.matchedCount}, modifiedCount=${updateMany.modifiedCount}`,
    );

    const updated = await students.findOne({ _id: first.insertedId });
    console.log('  Иван после updateOne:');
    printDoc(updated);

    ui.section('DELETE');
    const deleteOne = await students.deleteOne({ grade: { $lt: 3 } });
    ui.ok(`deleteOne(grade < 3): deletedCount=${deleteOne.deletedCount}`);

    const deleteMany = await students.deleteMany({ grade: { $lt: 3 } });
    ui.ok(`deleteMany(grade < 3): deletedCount=${deleteMany.deletedCount}`);

    console.log(`  Осталось документов: ${await students.countDocuments()}`);
  } finally {
    await database.close();
    void client;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
