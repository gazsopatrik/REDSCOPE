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
const helperUrl = dataModule(transpile(await readFile(new URL('../src/utils/findings.ts', import.meta.url), 'utf8')));
const source = transpile(await readFile(new URL('../src/pages/Findings.tsx', import.meta.url), 'utf8'));

let renderIndex = 0;
async function renderPage({ findings = [], severity = 'all', loading = false, error = false, projects = [{ id: 'p1', name: 'Test' }] } = {}) {
  const queryMock = dataModule(`export const useQuery = ({ queryKey }) => queryKey[0] === 'projects'
    ? { data: ${JSON.stringify(projects)}, isLoading: false, isError: false }
    : { data: ${JSON.stringify(findings)}, isLoading: ${loading}, isError: ${error} };`);
  const stateMock = dataModule(`// render ${renderIndex++}
    import React from ${JSON.stringify(import.meta.resolve('react'))};
    export default React;
    const values = ['', ${JSON.stringify(severity)}, 'all', '', 'risk_desc'];
    let index = 0;
    export const useState = () => [values[index++], () => {}];`);
  const apiMock = dataModule('export const getAllProjects = () => []; export const getFindings = () => [];');
  let page = source;
  for (const [specifier, replacement] of Object.entries({
    react: stateMock, '@tanstack/react-query': queryMock,
    'lucide-react': import.meta.resolve('lucide-react'), '../api/client': apiMock,
    '../utils/findings': helperUrl,
  })) page = page.replaceAll(`'${specifier}'`, JSON.stringify(replacement));
  // Unique modules give each render an independent mock state cursor.
  const { FindingsPage } = await import(dataModule(page));
  return renderToStaticMarkup(React.createElement(FindingsPage));
}
const finding = { id: 'f1', title: 'Review TLS', description: '', remediation: '', severity: 'high', status: 'candidate', risk_score: 70, confidence_score: 60 };

test('no stored findings explains assessment limits without a success indicator', async () => {
  const html = await renderPage();
  assert.match(html, /No Stored Findings/);
  assert.match(html, /does not confirm that targets were assessed or are safe/);
  assert.doesNotMatch(html, /lucide-circle-check|lucide-check-circle|accent-green/);
});
test('filtered-out findings provide recovery guidance instead of an assessment verdict', async () => {
  const html = await renderPage({ findings: [finding], severity: 'low' });
  assert.match(html, /No Matching Findings/);
  assert.match(html, /Clear filters to view the stored findings/);
  assert.match(html, /Clear filters<\/button>/);
  assert.doesNotMatch(html, /No Stored Findings|accent-green/);
});
test('loading, errors and absent projects are not reported as an empty assessment', async () => {
  for (const [options, expected] of [[{ loading: true }, /Loading findings/], [{ error: true }, /Could not load findings/], [{ projects: [] }, /No projects available/]]) {
    const html = await renderPage(options);
    assert.match(html, expected);
    assert.doesNotMatch(html, /No Stored Findings|No Matching Findings/);
  }
});
test('stored findings still render in the table', async () => {
  const html = await renderPage({ findings: [finding] });
  assert.match(html, /Review TLS/);
  assert.match(html, /<table/);
  assert.doesNotMatch(html, /No Stored Findings|No Matching Findings/);
});
