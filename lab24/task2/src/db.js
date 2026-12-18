const { openDatabase, DEFAULT_DB } = require('../../lib/mongo');

async function connectDatabase(options = {}) {
  return openDatabase({
    dbName: options.dbName || DEFAULT_DB,
    verbose: false,
  });
}

module.exports = { connectDatabase };
