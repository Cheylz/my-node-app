const { ObjectId } = require('mongodb');
const User = require('../models/user');
const { HttpError } = require('../errors');

function parseId(id) {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

async function list(ctx) {
  const users = await ctx.db.collection('users').find().sort({ created_at: 1 }).toArray();
  ctx.body = { data: users };
}

async function getById(ctx) {
  const _id = parseId(ctx.params.id);
  const user = _id ? await ctx.db.collection('users').findOne({ _id }) : null;
  if (!user) {
    throw new HttpError(404, 'User not found');
  }
  ctx.body = { data: user };
}

async function create(ctx) {
  const data = User.validate(ctx.request.body);
  const users = ctx.db.collection('users');
  const existing = await users.findOne({ email: data.email });
  if (existing) {
    throw new HttpError(409, 'Email already exists');
  }
  const document = User.toDocument(data);
  const result = await users.insertOne(document);
  ctx.status = 201;
  ctx.body = { data: { _id: result.insertedId, ...document } };
}

async function update(ctx) {
  const _id = parseId(ctx.params.id);
  if (!_id) {
    throw new HttpError(404, 'User not found');
  }
  const users = ctx.db.collection('users');
  const data = User.validate(ctx.request.body, { partial: true });
  if (data.email) {
    const existing = await users.findOne({ email: data.email, _id: { $ne: _id } });
    if (existing) {
      throw new HttpError(409, 'Email already exists');
    }
  }
  const user = await users.findOneAndUpdate(
    { _id },
    { $set: { ...data, updated_at: new Date() } },
    { returnDocument: 'after' },
  );
  if (!user) {
    throw new HttpError(404, 'User not found');
  }
  ctx.body = { data: user };
}

async function remove(ctx) {
  const _id = parseId(ctx.params.id);
  if (!_id) {
    throw new HttpError(404, 'User not found');
  }
  const result = await ctx.db.collection('users').deleteOne({ _id });
  if (result.deletedCount === 0) {
    throw new HttpError(404, 'User not found');
  }
  ctx.body = { data: { id: ctx.params.id, deleted: true } };
}

module.exports = { list, getById, create, update, remove };
