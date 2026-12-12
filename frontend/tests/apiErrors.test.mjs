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
const helperUrl = dataModule(transpile(await readFile(new URL('../src/utils/apiErrors.ts', import.meta.url), 'utf8')));
const { apiErrorMessage } = await import(helperUrl);
const apiError = (detail) => ({ message: 'Request failed with status code 422', response: { data: { detail } } });

test('prefers server text and falls back to network errors or a safe default', () => {
  assert.equal(apiErrorMessage(apiError('Report not found'), 'Failed'), 'Report not found');
  assert.equal(apiErrorMessage(new Error('Network Error'), 'Failed'), 'Network Error');
  for (const error of [null, undefined, {}, { message: {} }, { message: '  ' }]) {
    assert.equal(apiErrorMessage(error, 'Failed'), 'Failed');
  }
});
test('formats FastAPI field locations and messages without leaking input or context', () => {
  const error = apiError([
    { loc: ['body', 'title'], msg: 'String should have at most 255 characters', input: 'SECRET', ctx: { secret: 'SECRET' } },
    { loc: ['body', 'targets', 0, 'name'], msg: 'Field required' },
  ]);
  assert.equal(apiErrorMessage(error, 'Failed'),
    'title: String should have at most 255 characters; targets.0.name: Field required');
});
test('handles malformed detail entries and missing field locations', () => {
  assert.equal(apiErrorMessage(apiError([null, {}, { msg: {} }, { msg: 'Invalid request' }]), 'Failed'), 'Invalid request');
  for (const detail of [[], {}, [null, { msg: 12 }], '  ', false]) {
    assert.equal(apiErrorMessage(apiError(detail), 'Failed'), 'Request failed with status code 422');
  }
});

test('Reports page renders structured validation errors as an escaped accessible alert', async () => {
  const detail = [{ loc: ['body', 'title'], msg: '<img src=x onerror=alert(1)>', input: 'SECRET_INPUT' }];
  const queryMock = dataModule(`
    export const useQuery = () => ({ data: [], isLoading: false, isError: false });
    export const useQueryClient = () => ({ invalidateQueries() {} });
    export const useMutation = () => ({ isError: true, isPending: false, error: ${JSON.stringify(apiError(detail))} });
  `);
  const apiMock = dataModule('export const createReport = () => {}; export const getAllProjects = () => []; export const getReportDownloadUrl = () => ""; export const getReports = () => [];');
  let page = transpile(await readFile(new URL('../src/pages/Reports.tsx', import.meta.url), 'utf8'));
  for (const [specifier, replacement] of Object.entries({
    react: import.meta.resolve('react'), '@tanstack/react-query': queryMock,
    'lucide-react': import.meta.resolve('lucide-react'), '../api/client': apiMock,
    '../utils/apiErrors': helperUrl,
  })) page = page.replaceAll(`'${specifier}'`, JSON.stringify(replacement));
  const { ReportsPage } = await import(dataModule(page));
  const html = renderToStaticMarkup(React.createElement(ReportsPage));
  assert.match(html, /role="alert"/);
  assert.match(html, /title: &lt;img/);
  assert.doesNotMatch(html, /<img|SECRET_INPUT/);
  assert.match(html, /Generate HTML Report/);
});

let scansRenderId = 0;
async function renderScansError(error) {
  const stateMock = dataModule(`// ${scansRenderId++}
    import React from ${JSON.stringify(import.meta.resolve('react'))};
    export default React;
    let index = 0;
    export const useState = () => [['p1', true, 't1', 'selected_ports', 'invalid'][index++], () => {}];
  `);
  const queryMock = dataModule(`
    export const useQuery = ({ queryKey }) => ({ data: queryKey[0] === 'projects'
      ? [{ id: 'p1', name: 'Test' }] : queryKey[0] === 'targets'
      ? [{ id: 't1', target_value: '192.0.2.1', scope_status: 'allowed' }] : [],
      isLoading: false, isError: false });
    export const useQueryClient = () => ({ invalidateQueries() {} });
    export const useMutation = () => ({ isError: true, isPending: false, error: ${JSON.stringify(error)} });
  `);
  const apiMock = dataModule('export const getAllProjects = () => []; export const getTargets = () => []; export const getScans = () => []; export const createScan = () => { throw new Error("No live scans allowed in this test"); };');
  let page = transpile(await readFile(new URL('../src/pages/Scans.tsx', import.meta.url), 'utf8'));
  for (const [specifier, replacement] of Object.entries({ react: stateMock,
    '@tanstack/react-query': queryMock, 'lucide-react': import.meta.resolve('lucide-react'),
    '../api/client': apiMock, '../utils/apiErrors': helperUrl,
  })) page = page.replaceAll(`'${specifier}'`, JSON.stringify(replacement));
  const { ScansPage } = await import(dataModule(page));
  return renderToStaticMarkup(React.createElement(ScansPage));
}

test('scan validation errors render as escaped text and leave the form available for correction', async () => {
  const html = await renderScansError(apiError([
    { loc: ['body', 'custom_ports'], msg: '<img src=x> Invalid port', input: 'PRIVATE_INPUT', ctx: { secret: 'PRIVATE_CONTEXT' } },
    { loc: ['body', 'profile'], msg: 'Unsupported profile' },
  ]));
  assert.match(html, /role="alert"/);
  assert.match(html, /custom_ports: &lt;img src=x&gt; Invalid port; profile: Unsupported profile/);
  assert.doesNotMatch(html, /<img|PRIVATE_INPUT|PRIVATE_CONTEXT/);
  assert.match(html, /value="invalid"/);
  assert.match(html, /<button type="submit" style=/);
  assert.match(html, />Execute Scan<\/button>/);
});

test('scan errors support server text, network messages and malformed-response fallback', async () => {
  for (const [error, expected] of [
    [apiError('Target outside authorized scope'), 'Target outside authorized scope'],
    [{ message: 'Network Error' }, 'Network Error'],
    [{ response: { data: { detail: { unexpected: 'PRIVATE' } } } }, 'Scan execution failed.'],
    [null, 'Scan execution failed.'],
  ]) {
    const html = await renderScansError(error);
    assert.ok(html.includes(expected));
    assert.match(html, /role="alert"/);
    assert.doesNotMatch(html, /PRIVATE/);
  }
});
