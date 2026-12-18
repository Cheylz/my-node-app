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

function buildFilter(options = {}, { includeDeleted = false } = {}) {
  const filter = {};
  if (!includeDeleted) {
    filter.deleted_at = null;
  }
  if (options.group_name) {
    filter.group_name = options.group_name;
  }
  if (options.course !== undefined) {
    filter.course = Number(options.course);
  }
  if (options.age_min !== undefined || options.age_max !== undefined) {
    filter.age = {};
    if (options.age_min !== undefined) {
      filter.age.$gte = Number(options.age_min);
    }
    if (options.age_max !== undefined) {
      filter.age.$lte = Number(options.age_max);
    }
  }
  if (options.search) {
    filter.$text = { $search: options.search };
  }
  return filter;
}

function buildSort(sort, hasSearch) {
  if (hasSearch && (!sort || sort === '-created_at')) {
    return { score: { $meta: 'textScore' } };
  }
  const value = sort || '-created_at';
  const descending = value.startsWith('-');
  const field = descending ? value.slice(1) : value;
  return { [field]: descending ? -1 : 1 };
}

function sanitize(document) {
  if (!document) {
    return document;
  }
  const { password, ...rest } = document;
  void password;
  return rest;
}

const SEARCH_PROJECTION = {
  name: 1,
  email: 1,
  group_name: 1,
  age: 1,
  course: 1,
  created_at: 1,
  updated_at: 1,
  score: { $meta: 'textScore' },
};

class User {
  static collection = null;

  static client = null;

  static logger = { model() {} };

  static useDatabase(db, logger, client = null) {
    User.collection = db.collection('users');
    User.client = client;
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
    await collection.createIndex({ deleted_at: 1 }, { name: 'deleted_at_1' });
  }

  static validate(data, { partial = false } = {}) {
    return validate(partial ? updateUserSchema : createUserSchema, data);
  }

  static sanitize(document) {
    return sanitize(document);
  }

  static async count() {
    return User.users.countDocuments({ deleted_at: null });
  }

  static async findAll(options = {}) {
    const page = Math.max(Number(options.page) || 1, 1);
    const limit = Math.min(Math.max(Number(options.limit) || 10, 1), 100);
    const hasSearch = Boolean(options.search);
    const filter = buildFilter(options);
    const sort = buildSort(options.sort, hasSearch);

    const data = await User.users
      .find(filter, hasSearch ? { projection: SEARCH_PROJECTION } : {})
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray();
    const total = await User.users.countDocuments(filter);
    User.logger.model('find users');

    return {
      data,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit),
      },
    };
  }

  static async findForExport(options = {}) {
    const filter = buildFilter(options);
    const sort = buildSort(options.sort, false);
    User.logger.model('export users');
    return User.users.find(filter).sort(sort).toArray();
  }

  static async search(query, limit = 20) {
    const filter = { deleted_at: null, $text: { $search: query } };
    const data = await User.users
      .find(filter, { projection: SEARCH_PROJECTION })
      .sort({ score: { $meta: 'textScore' } })
      .limit(limit)
      .toArray();
    const total = await User.users.countDocuments(filter);
    User.logger.model('text search users');
    return { found: total, data };
  }

  static async getStats() {
    const [summary] = await User.users
      .aggregate([
        { $match: { deleted_at: null } },
        {
          $facet: {
            total: [{ $count: 'value' }],
            average: [{ $group: { _id: null, value: { $avg: '$age' } } }],
            byGroup: [
              { $group: { _id: '$group_name', count: { $sum: 1 } } },
              { $sort: { _id: 1 } },
            ],
            byCourse: [
              { $group: { _id: '$course', count: { $sum: 1 } } },
              { $sort: { _id: 1 } },
            ],
          },
        },
      ])
      .toArray();

    const toMap = (rows) =>
      rows.reduce((accumulator, row) => {
        accumulator[String(row._id)] = row.count;
        return accumulator;
      }, {});

    User.logger.model('aggregate users stats');
    return {
      total: summary.total[0] ? summary.total[0].value : 0,
      averageAge: summary.average[0] ? Number(summary.average[0].value.toFixed(2)) : 0,
      byGroup: toMap(summary.byGroup),
      byCourse: toMap(summary.byCourse),
    };
  }

  static async findById(id) {
    const _id = parseId(id);
    if (!_id) {
      return null;
    }
    return User.users.findOne({ _id, deleted_at: null });
  }

  static async findByEmail(email, excludeId = null) {
    const filter = { email, deleted_at: null };
    if (excludeId && ObjectId.isValid(excludeId)) {
      filter._id = { $ne: new ObjectId(excludeId) };
    }
    return User.users.findOne(filter);
  }

  static async findExistingEmails(emails) {
    if (emails.length === 0) {
      return [];
    }
    const rows = await User.users
      .find({ email: { $in: emails }, deleted_at: null })
      .project({ email: 1 })
      .toArray();
    return rows.map((row) => row.email);
  }

  static async create(data) {
    User.logger.model('insertOne users');
    const role = ['user', 'admin', 'moderator'].includes(data.role) ? data.role : 'user';
    const visited = User.validate(data);
    const now = new Date();
    const document = {
      ...visited,
      role,
      avatar: null,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    const result = await User.users.insertOne(document);
    return { _id: result.insertedId, ...document };
  }

  static async bulkCreate(items) {
    const now = new Date();
    const documents = items.map((item) => ({
      ...item,
      role: 'user',
      created_at: now,
      updated_at: now,
      deleted_at: null,
    }));

    User.logger.model('insertMany users');
    if (!User.client) {
      const result = await User.users.insertMany(documents, { ordered: true });
      return { insertedCount: result.insertedCount };
    }

    const session = User.client.startSession();
    try {
      session.startTransaction();
      User.logger.model('BEGIN TRANSACTION');
      const result = await User.users.insertMany(documents, { session, ordered: true });
      await session.commitTransaction();
      User.logger.model('COMMIT');
      return { insertedCount: result.insertedCount };
    } catch (error) {
      await session.abortTransaction().catch(() => {});
      User.logger.model('ROLLBACK');
      throw error;
    } finally {
      await session.endSession();
    }
  }

  static async update(id, data) {
    const _id = parseId(id);
    if (!_id) {
      return null;
    }
    const changes = User.validate(data, { partial: true });
    User.logger.model('findOneAndUpdate users');
    return User.users.findOneAndUpdate(
      { _id, deleted_at: null },
      { $set: { ...changes, updated_at: new Date() } },
      { returnDocument: 'after' },
    );
  }

  static async setAvatar(id, avatar) {
    const _id = parseId(id);
    if (!_id) {
      return null;
    }
    User.logger.model('findOneAndUpdate users avatar');
    return User.users.findOneAndUpdate(
      { _id, deleted_at: null },
      { $set: { avatar, updated_at: new Date() } },
      { returnDocument: 'after' },
    );
  }

  static async delete(id) {
    const _id = parseId(id);
    if (!_id) {
      return 0;
    }
    User.logger.model('soft delete users');
    const now = new Date();
    const result = await User.users.updateOne(
      { _id, deleted_at: null },
      { $set: { deleted_at: now, updated_at: now } },
    );
    return result.modifiedCount;
  }
}

module.exports = User;
