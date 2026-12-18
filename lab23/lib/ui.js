function section(title) {
  console.log(`\n--- ${title} ---`);
}

function ok(message) {
  console.log(`  [OK] ${message}`);
}

function fail(message) {
  console.log(`  [FAIL] ${message}`);
}

function info(message) {
  console.log(`  ${message}`);
}

function item(message) {
  console.log(`  - ${message}`);
}

function json(value, indent = 2) {
  console.log(
    JSON.stringify(value, null, indent)
      .split('\n')
      .map((line) => `  ${line}`)
      .join('\n'),
  );
}

function bytes(value) {
  return `${(value / 1024 / 1024).toFixed(1)} МБ`;
}

module.exports = { section, ok, fail, info, item, json, bytes };
