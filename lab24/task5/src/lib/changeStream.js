function sanitizeChangeDocument(document) {
  if (!document) {
    return document;
  }
  const { password, ...rest } = document;
  void password;
  return rest;
}

function resolveEvent(change) {
  if (change.operationType === 'insert') {
    return 'user.created';
  }
  if (change.operationType === 'delete') {
    return 'user.deleted';
  }
  const document = change.fullDocument;
  if (
    document &&
    document.deleted_at &&
    document.updated_at &&
    new Date(document.deleted_at).getTime() === new Date(document.updated_at).getTime()
  ) {
    return 'user.deleted';
  }
  return 'user.updated';
}

function startUserChangeStream({ db, wsHub, logger }) {
  const collection = db.collection('users');
  const stream = collection.watch(
    [{ $match: { operationType: { $in: ['insert', 'update', 'replace', 'delete'] } } }],
    { fullDocument: 'updateLookup' },
  );

  stream.on('change', (change) => {
    const event = resolveEvent(change);
    const data = change.fullDocument
      ? sanitizeChangeDocument(change.fullDocument)
      : { _id: change.documentKey ? change.documentKey._id : null };
    wsHub.broadcast(event, data);
  });

  stream.on('error', (error) => {
    logger.error(`Change Stream ошибка: ${error.message}`);
  });

  logger.info('Change Stream запущен (коллекция users)');
  return stream;
}

module.exports = { resolveEvent, startUserChangeStream };
