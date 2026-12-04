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

test('finding details expose description and structured evidence as inert text', async () => {
  const html = await renderPage({ findings: [{ ...finding,
    title: '<img src=x onerror=alert(1)>',
    description: '<script>alert(1)</script>\nSecond line',
    evidence: { banner: '<svg onload=alert(1)>', url: 'https://example.test/', count: 0, confirmed: false, nested: { ports: [443] } },
  }] });
  assert.match(html, /<details/);
  assert.doesNotMatch(html, /<details[^>]*\sopen(?:[\s=>])/);
  assert.match(html, /View details for &lt;img/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;\nSecond line/);
  assert.match(html, /&quot;count&quot;: 0/);
  assert.match(html, /&quot;confirmed&quot;: false/);
  assert.match(html, /&quot;ports&quot;: \[\s+443/);
  assert.match(html, /tabindex="0"/);
  assert.match(html, /candidate findings still require applicability review/);
  assert.doesNotMatch(html, /<script|<img|<svg onload|href="https:\/\/example/);
});

test('missing, null and empty evidence has explicit fallback guidance', async () => {
  for (const evidence of [undefined, null, {}]) {
    const html = await renderPage({ findings: [{ ...finding, description: '   ', evidence }] });
    assert.match(html, /No description recorded\./);
    assert.match(html, /No evidence recorded\./);
    assert.doesNotMatch(html, /<pre/);
  }
});

test('multiple finding details retain their own content and accessible labels', async () => {
  const html = await renderPage({ findings: [
    { ...finding, title: 'First finding', description: 'First description', evidence: { source: 'first' } },
    { ...finding, id: 'f2', title: 'Second finding', description: 'Second description', evidence: { source: 'second' } },
  ] });
  assert.equal((html.match(/<details/g) || []).length, 2);
  assert.match(html, /View details for First finding/);
  assert.match(html, /View details for Second finding/);
  assert.match(html, /First description/);
  assert.match(html, /Second description/);
});
