import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';

// Use the project's existing TypeScript compiler; no test-only dependencies.
const source = await readFile(new URL('../src/utils/findings.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
});
const { filterFindings, findingStatusLabels } = await import(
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
