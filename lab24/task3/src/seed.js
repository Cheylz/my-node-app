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

function generateUsers(count, seedValue = 2024) {
  const random = createRandom(seedValue);
  const users = [];
  const startOfYear = Date.UTC(2025, 0, 1);
  for (let index = 0; index < count; index += 1) {
    const firstName = FIRST_NAMES[Math.floor(random() * FIRST_NAMES.length)];
    const lastName = LAST_NAMES[Math.floor(random() * LAST_NAMES.length)];
    const createdAt = new Date(startOfYear + Math.floor(random() * 31536000000));
    users.push({
      name: `${firstName} ${lastName}`,
      email: `user${index + 1}@example.com`,
      group_name: GROUPS[Math.floor(random() * GROUPS.length)],
      age: 17 + Math.floor(random() * 14),
      course: 1 + Math.floor(random() * 4),
      created_at: createdAt,
      updated_at: createdAt,
    });
  }
  return users;
}

module.exports = { generateUsers };
