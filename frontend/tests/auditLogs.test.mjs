import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const dataModule = (source) => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
}).outputText;
const helperUrl = dataModule(transpile(await readFile(new URL('../src/utils/auditLogs.ts', import.meta.url), 'utf8')));
const { filterAuditLogs } = await import(helperUrl);
const logs = [
  { id: '1', timestamp: '2026-01-01T00:00:00Z', actor: 'Alice', action: 'scan_failed', entity_type: 'scan', entity_id: 'scan-123' },
  { id: '2', timestamp: '2026-01-01T00:00:00Z', actor: 'Bob', action: 'report_generated', entity_type: 'report' },
];

test('searches each advertised field ignoring case and surrounding whitespace', () => {
  for (const query of [' ALICE ', 'FAILED', 'scan', '123']) assert.deepEqual(filterAuditLogs(logs, query), [logs[0]]);
  assert.deepEqual(filterAuditLogs(logs, 'report'), [logs[1]]);
});
test('clearing search restores order without changing cached events', () => {
  const original = structuredClone(logs);
  filterAuditLogs(logs, 'Bob');
  assert.deepEqual(filterAuditLogs(logs, '  '), logs);
  assert.deepEqual(logs, original);
  assert.notEqual(filterAuditLogs(logs, ''), logs);
});
test('handles missing IDs, empty lists and literal regex characters', () => {
  assert.deepEqual(filterAuditLogs([], 'x'), []);
  assert.deepEqual(filterAuditLogs(logs, '.*'), []);
  assert.deepEqual(filterAuditLogs(logs, 'missing'), []);
  assert.deepEqual(filterAuditLogs([{ ...logs[0], actor: 'user[1]' }], '[1]').length, 1);
});

let renderIndex = 0;
async function renderPage(rows, query) {
  const stateMock = dataModule(`// ${renderIndex++}\nimport React from ${JSON.stringify(import.meta.resolve('react'))};
    export default React; let index = 0;
    export const useState = () => [['', ${JSON.stringify(query)}][index++], () => {}];`);
  const queryMock = dataModule(`export const useQuery = ({ queryKey }) => ({
    data: queryKey[0] === 'projects' ? [{ id: 'p1', name: 'Test' }] : ${JSON.stringify(rows)}, isLoading: false, isError: false });`);
  const apiMock = dataModule('export const getAllProjects = () => []; export const getAuditLogs = () => [];');
  let page = transpile(await readFile(new URL('../src/pages/AuditLog.tsx', import.meta.url), 'utf8'));
  for (const [specifier, replacement] of Object.entries({ react: stateMock, '@tanstack/react-query': queryMock,
    'lucide-react': import.meta.resolve('lucide-react'), '../api/client': apiMock, '../utils/auditLogs': helperUrl,
  })) page = page.replaceAll(`'${specifier}'`, JSON.stringify(replacement));
  const { AuditLogPage } = await import(dataModule(page));
  return renderToStaticMarkup(React.createElement(AuditLogPage));
}
test('page shows scoped counts, matching rows and safely escaped entity IDs', async () => {
  const html = await renderPage([{ ...logs[0], entity_id: '<img src=x>' }, logs[1]], 'Alice');
  assert.match(html, /Showing 1 of 2 loaded events/);
  assert.match(html, /not the full audit history/);
  assert.match(html, /for="audit-search"/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.doesNotMatch(html, /<img|report_generated/);
});
test('page distinguishes no matches from no recorded events', async () => {
  const filtered = await renderPage(logs, 'missing');
  assert.match(filtered, /No loaded events match/);
  assert.match(filtered, /Clear search<\/button>/);
  assert.match(filtered, /Showing 0 of 2 loaded events/);
  const empty = await renderPage([], '');
  assert.match(empty, /No audit log records for this project yet/);
  assert.doesNotMatch(empty, /No loaded events match/);
});

test('event details are collapsed, keyboard accessible and safely rendered without losing values', async () => {
  const html = await renderPage([{ ...logs[0], details: {
    reason: '<script>alert(1)</script>', approved: false, count: 0, nested: { note: 'x'.repeat(500) },
  } }], '');
  assert.match(html, /<details><summary[^>]*>View event details<\/summary>/);
  assert.doesNotMatch(html, /<details[^>]*\bopen\b|<script>/);
  assert.match(html, /<pre tabindex="0" aria-label="Details for scan_failed event 1"/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /&quot;approved&quot;: false/);
  assert.match(html, /&quot;count&quot;: 0/);
  assert.match(html, new RegExp('x'.repeat(500)));
  assert.match(html, /max-height:16rem;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere/);
});

test('missing, null and empty details have an explicit message without an empty disclosure', async () => {
  for (const details of [undefined, null, {}]) {
    const html = await renderPage([{ ...logs[0], details }], '');
    assert.match(html, /No event details recorded\./);
    assert.doesNotMatch(html, /<details>|<pre/);
  }
});
