const { ObjectId } = require('mongodb');
const Student = require('../models/Student');
const { HttpError } = require('../lib/httpError');

const SORT_FIELDS = ['name', 'grade', 'course', 'created_at', 'group_name'];

class StudentDAO {
  constructor({ db, client, logger }) {
    this.db = db;
    this.client = client;
    this.logger = logger;
    this.collection = db.collection('students');
  }

  async applySchema() {
    const validator = { $jsonSchema: Student.jsonSchema() };
    try {
      await this.db.createCollection('students', {
        validator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    } catch (error) {
      if (error.codeName !== 'NamespaceExists' && error.code !== 48) {
        throw error;
      }
      await this.db.command({
        collMod: 'students',
        validator,
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }
  }

  async ensureIndexes() {
    await this.collection.createIndex({ group_name: 1 }, { name: 'group_name_1' });
    await this.collection.createIndex({ name: 'text' }, { name: 'name_text' });
    await this.collection.createIndex({ email: 1 }, { name: 'email_1', unique: true });
  }

  parseId(id) {
    if (!ObjectId.isValid(id)) {
      return null;
    }
    return new ObjectId(id);
  }

  async count() {
    return this.collection.countDocuments();
  }

  async create(data) {
    const startedAt = performance.now();
    const document = Student.toDocument(Student.validate(data));
    const result = await this.collection.insertOne(document);
    this.logger.op('insertOne students', performance.now() - startedAt);
    return { _id: result.insertedId, ...document };
  }

  async findById(id) {
    const startedAt = performance.now();
    const objectId = this.parseId(id);
    const document = objectId ? await this.collection.findOne({ _id: objectId }) : null;
    this.logger.op('findOne students', performance.now() - startedAt);
    return document;
  }

  async findAll(options = {}) {
    const startedAt = performance.now();
    const limit = Math.min(Math.max(Number(options.limit) || 10, 1), 100);
    const offset = Math.max(Number(options.offset) || 0, 0);
    const filter = {};

    if (options.group_name) {
      filter.group_name = options.group_name;
    }
    if (options.course !== undefined) {
      filter.course = Number(options.course);
    }

    let sortField = 'created_at';
    let sortDirection = -1;
    if (options.sort) {
      sortField = options.sort.startsWith('-') ? options.sort.slice(1) : options.sort;
      sortDirection = options.sort.startsWith('-') ? -1 : 1;
      if (!SORT_FIELDS.includes(sortField)) {
        throw new HttpError(400, 'Validation failed', [
          { field: 'sort', message: `допустимые поля: ${SORT_FIELDS.join(', ')}` },
        ]);
      }
    }

    const [data, total] = await Promise.all([
      this.collection
        .find(filter)
        .sort({ [sortField]: sortDirection })
        .skip(offset)
        .limit(limit)
        .toArray(),
      this.collection.countDocuments(filter),
    ]);

    this.logger.op('find students', performance.now() - startedAt);
    return { data, pagination: { total, limit, offset } };
  }

  async update(id, data) {
    const startedAt = performance.now();
    const objectId = this.parseId(id);
    if (!objectId) {
      return null;
    }
    const changes = Student.validate(data, { partial: true });
    const document = await this.collection.findOneAndUpdate(
      { _id: objectId },
      { $set: { ...changes, updated_at: new Date() } },
      { returnDocument: 'after' },
    );
    this.logger.op('findOneAndUpdate students', performance.now() - startedAt);
    return document;
  }

  async delete(id) {
    const startedAt = performance.now();
    const objectId = this.parseId(id);
    if (!objectId) {
      return 0;
    }
    const result = await this.collection.deleteOne({ _id: objectId });
    this.logger.op('deleteOne students', performance.now() - startedAt);
    return result.deletedCount;
  }

  async search(query, limit = 10) {
    const startedAt = performance.now();
    const data = await this.collection
      .find(
        { $text: { $search: query } },
        {
          projection: {
            name: 1,
            email: 1,
            group_name: 1,
            grade: 1,
            score: { $meta: 'textScore' },
          },
        },
      )
      .sort({ score: { $meta: 'textScore' } })
      .limit(limit)
      .toArray();
    const total = await this.collection.countDocuments({ $text: { $search: query } });
    this.logger.op('search students', performance.now() - startedAt);
    return { found: total, data };
  }

  async getStats() {
    const startedAt = performance.now();
    const [summary] = await this.collection
      .aggregate([
        {
          $facet: {
            total: [{ $count: 'value' }],
            average: [{ $group: { _id: null, value: { $avg: '$grade' } } }],
            byGroup: [{ $group: { _id: '$group_name', count: { $sum: 1 } } }],
            byCourse: [{ $group: { _id: '$course', count: { $sum: 1 } } }],
          },
        },
      ])
      .toArray();

    const toMap = (rows) =>
      rows.reduce((accumulator, row) => {
        accumulator[String(row._id)] = row.count;
        return accumulator;
      }, {});

    this.logger.op('aggregate students stats', performance.now() - startedAt);
    return {
      total: summary.total[0] ? summary.total[0].value : 0,
      averageGrade: summary.average[0] ? Number(summary.average[0].value.toFixed(2)) : 0,
      byGroup: toMap(summary.byGroup),
      byCourse: toMap(summary.byCourse),
    };
  }

  async batchCreate(items) {
    const documents = items.map((item) => Student.toDocument(Student.validate(item)));
    const session = this.client.startSession();
    const startedAt = performance.now();
    try {
      session.startTransaction();
      this.logger.op('BEGIN TRANSACTION', 0);
      const result = await this.collection.insertMany(documents, { session, ordered: true });
      this.logger.op(`insertMany (${result.insertedCount} документов)`, performance.now() - startedAt);
      await session.commitTransaction();
      this.logger.op('COMMIT', performance.now() - startedAt);
      return { inserted: result.insertedCount, insertedIds: result.insertedIds };
    } catch (error) {
      await session.abortTransaction().catch(() => {});
      this.logger.error(`ROLLBACK: ${error.message}`);
      throw error;
    } finally {
      await session.endSession();
    }
  }
}

module.exports = StudentDAO;
