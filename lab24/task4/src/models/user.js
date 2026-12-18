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

function buildFilter(options = {}) {
  const filter = {};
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
    return User.users.find(filter).sort(sort).toArray();
  }

  static async search(query, limit = 20) {
    const filter = { $text: { $search: query } };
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
    const role = ['user', 'admin', 'moderator'].includes(data.role) ? data.role : 'user';
    const visited = User.validate(data);
    const now = new Date();
    const document = { ...visited, role, created_at: now, updated_at: now };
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
