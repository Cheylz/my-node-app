function toEvent(change) {
  const event = {
    type: 'change',
    operationType: change.operationType,
    documentKey: { _id: change.documentKey._id.toString() },
  };
  if (change.fullDocument) {
    event.fullDocument = change.fullDocument;
  }
  return event;
}

function startChangeStream({ db, hub, logger }) {
  const stream = db.collection('students').watch([], { fullDocument: 'updateLookup' });
  let closed = false;

  const reader = (async () => {
    try {
      for await (const change of stream) {
        const event = toEvent(change);
        logger.info(
          `Change Stream: ${event.operationType} _id=${event.documentKey._id}` +
            (event.fullDocument ? ` name="${event.fullDocument.name}"` : ''),
        );
        hub.broadcast(event);
      }
    } catch (error) {
      if (!closed) {
        logger.error(`Change Stream ошибка: ${error.message}`);
      }
    }
  })();

  return {
    async close() {
      closed = true;
      await stream.close().catch(() => {});
      await Promise.race([reader, new Promise((resolve) => setTimeout(resolve, 1000))]);
    },
  };
}

module.exports = { startChangeStream };
