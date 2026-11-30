import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

// Use the project's existing TypeScript compiler; no test-only dependencies.
const source = await readFile(new URL('../src/utils/findings.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
});
const { filterFindings, findingStatusLabels, sortFindings } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputText).toString('base64')
);
const findings = [
  { id: '1', title: 'TLS certificate', severity: 'high', status: 'validated', description: 'Expired', remediation: 'Renew certificate' },
  { id: '2', title: 'TLS configuration', severity: 'low', status: 'remediated' },
  { id: '3', title: 'SSH banner', severity: 'high', status: 'false_positive' },
];
const ids = (rows) => rows.map(({ id }) => id);

test('omitting status preserves existing filtering and result order', () => {
  assert.deepEqual(ids(filterFindings(findings, 'all', '')), ['1', '2', '3']);
});
test('filters every supported lifecycle status independently', () => {
  const rows = Object.keys(findingStatusLabels).map((status, i) => ({
    id: String(i), title: 'Finding', severity: 'high', status,
  }));
  for (const row of rows) {
    assert.deepEqual(filterFindings(rows, 'all', '', row.status), [row]);
  }
});
test('status, severity and search must all match', () => {
  assert.deepEqual(ids(filterFindings(findings, 'HIGH', '  RENEW  ', 'validated')), ['1']);
  assert.deepEqual(filterFindings(findings, 'low', 'TLS', 'validated'), []);
});
test('search includes descriptions and tolerates missing optional text', () => {
  assert.deepEqual(ids(filterFindings(findings, 'all', 'expired')), ['1']);
  assert.deepEqual(filterFindings(findings, 'all', 'missing'), []);
});
test('clearing all filters restores all findings without mutating input', () => {
  const snapshot = structuredClone(findings);
  assert.deepEqual(ids(filterFindings(findings, 'all', '', 'remediated')), ['2']);
  assert.deepEqual(ids(filterFindings(findings, 'all', '', 'all')), ['1', '2', '3']);
  assert.deepEqual(findings, snapshot);
});
test('empty data and no matches return empty lists', () => {
  assert.deepEqual(filterFindings([], 'all', '', 'validated'), []);
  assert.deepEqual(filterFindings(findings, 'all', '', 'candidate'), []);
});

const scoredFindings = [
  { ...findings[0], title: 'Zulu', risk_score: 20, confidence_score: 90 },
  { ...findings[1], title: 'alpha', risk_score: 80, confidence_score: 0 },
  { ...findings[2], title: 'Beta', risk_score: 50, confidence_score: 60 },
];
test('orders numeric risk and confidence scores, preserving zero', () => {
  assert.deepEqual(ids(sortFindings(scoredFindings, 'risk_desc')), ['2', '3', '1']);
  assert.deepEqual(ids(sortFindings(scoredFindings, 'confidence_asc')), ['2', '3', '1']);
  assert.deepEqual(ids(sortFindings(scoredFindings, 'confidence_desc')), ['1', '3', '2']);
});
test('sorts titles case-insensitively', () => {
  assert.deepEqual(ids(sortFindings(scoredFindings, 'title')), ['2', '3', '1']);
});
test('sorting composes with filters without mutating cached rows', () => {
  const rows = Object.freeze(scoredFindings.map(row => Object.freeze({ ...row })));
  assert.deepEqual(ids(sortFindings(filterFindings(rows, 'high', ''), 'risk_desc')), ['3', '1']);
  assert.deepEqual(ids(rows), ['1', '2', '3']);
  assert.notEqual(sortFindings(rows, 'risk_desc'), rows);
});
test('equal scores preserve incoming order and empty input stays empty', () => {
  const rows = scoredFindings.map(row => ({ ...row, risk_score: 10 }));
  assert.deepEqual(ids(sortFindings(rows, 'risk_desc')), ['1', '2', '3']);
  assert.deepEqual(sortFindings([], 'title'), []);
});
test('unavailable scores sort last in both directions', () => {
  const rows = [null, undefined, NaN, Infinity].map((value, i) => ({
    ...scoredFindings[0], id: 'missing-' + i, confidence_score: value, risk_score: value,
  }));
  for (const sort of ['risk_desc', 'confidence_asc', 'confidence_desc']) {
    assert.deepEqual(ids(sortFindings([...rows, scoredFindings[1]], sort)),
      ['2', 'missing-0', 'missing-1', 'missing-2', 'missing-3']);
  }
});
