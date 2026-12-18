const { ObjectId } = require('mongodb');

const OBJECT_ID_PREFIX = '@@ObjectId:';
const OBJECT_ID_SUFFIX = '@@';

function normalize(value) {
  if (value instanceof ObjectId) {
    return `${OBJECT_ID_PREFIX}${value.toHexString()}${OBJECT_ID_SUFFIX}`;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map(normalize);
  }
  if (value && typeof value === 'object') {
    const result = {};
    for (const [key, entry] of Object.entries(value)) {
      result[key] = normalize(entry);
    }
    return result;
  }
  return value;
}

function spaceCommas(text) {
  let result = '';
  let inQuotes = false;
  let escaped = false;
  for (const char of text) {
    if (inQuotes) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inQuotes = false;
      }
      result += char;
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      result += char;
      continue;
    }
    if (char === ',') {
      result += ', ';
      continue;
    }
    result += char;
  }
  return result;
}

function formatDoc(document) {
  const raw = JSON.stringify(normalize(document))
    .replace(/"([^"]+)":/g, '$1: ')
    .replace(
      new RegExp(`"${OBJECT_ID_PREFIX}([0-9a-f]+)${OBJECT_ID_SUFFIX}"`, 'g'),
      'ObjectId("$1")',
    );
  return spaceCommas(raw);
}

function printDoc(document, prefix = '  ') {
  console.log(`${prefix}${formatDoc(document)}`);
}

function printDocs(documents, prefix = '  ') {
  for (const document of documents) {
    printDoc(document, prefix);
  }
}

function printIds(ids) {
  return Object.entries(ids)
    .map(([key, value]) => `${key}=ObjectId("${value.toHexString()}")`)
    .join(', ');
}

module.exports = { formatDoc, printDoc, printDocs, printIds };
