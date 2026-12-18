module.exports = {
  id: '001_add_deleted_at',
  async up(db) {
    const users = db.collection('users');
    await users.updateMany(
      { deleted_at: { $exists: false } },
      { $set: { deleted_at: null } },
    );
    await users.updateMany(
      { avatar: { $exists: false } },
      { $set: { avatar: null } },
    );
    await users.createIndex({ deleted_at: 1 }, { name: 'deleted_at_1' });
  },
};
