const { ObjectId } = require('mongodb');
const { createUserSchema, updateUserSchema } = require('../schemas/userSchemas');
const { HttpError } = require('../errors');

function validate(schema, data) {
  const { error, value } = schema.validate(data, {
    abortEarly: false,
    stripUnknown: true,
    convert: true,
  });
  if (error) {
    const details = error.details.map((detail) => ({
      field: detail.path.join('.'),
      message: detail.message,
    }));
    throw new HttpError(400, 'Validation failed', details);
  }
  return value;
}

function parseId(id) {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

class User {
  static collection = null;

  static logger = { model() {} };

  static useDatabase(db, logger) {
    User.collection = db.collection('users');
    if (logger) {
      User.logger = logger;
    }
  }

  static get users() {
    if (!User.collection) {
      throw new Error('User.useDatabase(db) не был вызван');
    }
    return User.collection;
  }

  static async ensureIndexes(db) {
    const collection = db.collection('users');
    await collection.createIndex({ email: 1 }, { unique: true, name: 'email_1' });
    await collection.createIndex({ group_name: 1 }, { name: 'group_name_1' });
    await collection.createIndex({ name: 'text', email: 'text' }, { name: 'name_email_text' });
  }

  static validate(data, { partial = false } = {}) {
    return validate(partial ? updateUserSchema : createUserSchema, data);
  }

  static async count() {
    return User.users.countDocuments();
  }

  static async findAll(options = {}) {
    return User.users.find().sort({ created_at: options.sort === 'desc' ? -1 : 1 }).toArray();
  }

  static async findById(id) {
    const _id = parseId(id);
    if (!_id) {
      return null;
    }
    return User.users.findOne({ _id });
  }

  static async findByEmail(email, excludeId = null) {
    const filter = { email };
    if (excludeId && ObjectId.isValid(excludeId)) {
      filter._id = { $ne: new ObjectId(excludeId) };
    }
    return User.users.findOne(filter);
  }

  static async create(data) {
    User.logger.model('insertOne users');
    const visited = User.validate(data);
    const now = new Date();
    const document = { ...visited, created_at: now, updated_at: now };
    const result = await User.users.insertOne(document);
    return { _id: result.insertedId, ...document };
  }

  static async update(id, data) {
    const _id = parseId(id);
    if (!_id) {
      return null;
    }
    const changes = User.validate(data, { partial: true });
    User.logger.model('findOneAndUpdate users');
    return User.users.findOneAndUpdate(
      { _id },
      { $set: { ...changes, updated_at: new Date() } },
      { returnDocument: 'after' },
    );
  }

  static async delete(id) {
    const _id = parseId(id);
    if (!_id) {
      return 0;
    }
    User.logger.model('deleteOne users');
    const result = await User.users.deleteOne({ _id });
    return result.deletedCount;
  }
}

module.exports = User;
