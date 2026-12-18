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

function generateStudents(count, seedValue = 2024) {
  const random = createRandom(seedValue);
  const students = [];
  for (let index = 0; index < count; index += 1) {
    const firstName = FIRST_NAMES[Math.floor(random() * FIRST_NAMES.length)];
    const lastName = LAST_NAMES[Math.floor(random() * LAST_NAMES.length)];
    students.push({
      name: `${firstName} ${lastName}`,
      email: `student${Date.now()}_${index}@example.com`,
      group_name: GROUPS[Math.floor(random() * GROUPS.length)],
      course: 1 + Math.floor(random() * 4),
      grade: Number((2 + random() * 3).toFixed(2)),
      tags: [],
    });
  }
  return students;
}

async function seedStudents(service, count) {
  const students = generateStudents(count);
  const result = await service.batchCreate(students);
  return result.inserted;
}

module.exports = { generateStudents, seedStudents };
