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
const source = transpile(await readFile(new URL('../src/pages/Targets.tsx', import.meta.url), 'utf8'));
const helper = dataModule(transpile(await readFile(new URL('../src/utils/apiErrors.ts', import.meta.url), 'utf8')));
let index = 0;
async function page(mutation = {}) {
  const queryMock = dataModule(`// instance ${index++}
    export const configs = [], calls = [], invalidations = [];
    export const useQueryClient = () => ({ invalidateQueries: (key) => invalidations.push(key) });
    export const useQuery = ({queryKey}) => ({data: queryKey[0] === 'projects' ? [] : [
      {id:'t1',target_value:'first.example',scope_status:'allowed',resolved_addresses:[]},
      {id:'t2',target_value:'second.example',scope_status:'excluded',resolved_addresses:[]}
    ]});
    export const useMutation = (config) => {
      configs.push(config);
      return { ...(configs.length === 2 ? ${JSON.stringify(mutation)} : {}), mutate: (id) => calls.push(id) };
    };`);
  const apiMock = dataModule('export const getAllProjects = () => []; export const getAllTargets = () => []; export const createTarget = () => {}; export const validateTargetScope = () => {};');
  const stateMock = dataModule(`import React from ${JSON.stringify(import.meta.resolve('react'))}; export default React; export const useState = (value) => [value, () => {}];`);
  let code = source;
  for (const [specifier, replacement] of Object.entries({
    react: stateMock, '@tanstack/react-query': queryMock, 'lucide-react': import.meta.resolve('lucide-react'),
    '../api/client': apiMock, '../utils/apiErrors': helper,
  })) code = code.replaceAll(`'${specifier}'`, JSON.stringify(replacement));
  const { TargetsPage } = await import(dataModule(code));
  const element = TargetsPage();
  return {html: renderToStaticMarkup(element), element, mock: await import(queryMock)};
}
function buttons(node) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(buttons);
  return [...(node.type === 'button' && node.props['aria-label'] ? [node] : []), ...buttons(node.props?.children)];
}

test('pending scope verification disables all rows and identifies the requested target', async () => {
  const {html, element} = await page({isPending:true, variables:'t2'});
  const controls = buttons(element);
  assert.equal(controls.length, 2);
  assert.ok(controls.every(button => button.props.disabled));
  assert.match(html, /role="status"/);
  assert.match(html, /previous check until refreshed/);
  assert.match(html, /second.example[\s\S]*Verifying\.\.\./);
  assert.equal((html.match(/Verifying\.\.\./g) || []).length, 1);
});

test('failed verification renders escaped API details and retry guidance without changing scope badges', async () => {
  const {html, element} = await page({isError:true, error:{response:{data:{detail:'<script>offline</script>'}}}});
  assert.match(html, /role="alert"/);
  assert.match(html, /&lt;script&gt;offline&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /has not been refreshed/);
  assert.match(html, /ALLOWED/);
  assert.match(html, /EXCLUDED/);
  assert.ok(buttons(element).every(button => !button.props.disabled));
});

test('idle and completed states allow verification of the correct row and refresh the target cache', async () => {
  const {html, element, mock} = await page();
  assert.doesNotMatch(html, /Could not verify scope|Verifying\.\.\./);
  buttons(element)[1].props.onClick();
  assert.deepEqual(mock.calls, ['t2']);
  mock.configs[1].onSuccess();
  assert.deepEqual(mock.invalidations, [{queryKey:['targets']}]);
});

test('unstructured errors use a readable fallback', async () => {
  const {html} = await page({isError:true, error:{response:{data:{detail:{unexpected:true}}}}});
  assert.match(html, /Scope verification failed\./);
  assert.doesNotMatch(html, /\[object Object\]/);
});
