const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const sql = readFileSync('database/schema.sql', 'utf8');
const tables = new Set([...sql.matchAll(/CREATE TABLE (\w+\.\w+)/g)].map((match) => match[1]));

test('canonical namespaces and qualified references', () => {
  const namespaces = [...sql.matchAll(/CREATE SCHEMA (\w+)/g)].map((match) => match[1]);
  assert.deepEqual(namespaces, ['core', 'moderation', 'analytics']);
  for (const [, reference] of sql.matchAll(/(?:REFERENCES|CREATE (?:UNIQUE )?INDEX \w+ ON) (\w+\.\w+)/g)) {
    assert.ok(tables.has(reference), reference);
  }
  assert.doesNotMatch(sql, /\b(?:DROP|TRUNCATE)\b/i);
});
