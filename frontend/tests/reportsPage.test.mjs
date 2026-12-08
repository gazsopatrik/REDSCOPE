import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ts from 'typescript';
import { renderToStaticMarkup } from 'react-dom/server';

const dataModule = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const transpile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
}).outputText;
const source = transpile(await readFile(new URL('../src/pages/Reports.tsx', import.meta.url), 'utf8'));
const helper = dataModule(transpile(await readFile(new URL('../src/utils/apiErrors.ts', import.meta.url), 'utf8')));
let instance = 0;
async function page({title = '', mutation = {}, projects = [{id:'p1',name:'Lab'}]} = {}) {
  const queryMock = dataModule(`// ${instance++}
    export const configs = [], calls = [], invalidations = [];
    export const useQueryClient = () => ({invalidateQueries: key => invalidations.push(key)});
    export const useQuery = ({queryKey}) => ({data: queryKey[0] === 'projects' ? ${JSON.stringify(projects)} : []});
    export const useMutation = config => { configs.push(config); return {...${JSON.stringify(mutation)}, mutate: request => calls.push(request), reset: () => {}}; };`);
  const apiMock = dataModule(`// ${instance++}
    export const requests = [];
    export const createReport = (...args) => {requests.push(args); return Promise.resolve({id:'r1'});};
    export const getAllProjects = () => []; export const getReports = () => []; export const getReportDownloadUrl = () => '';`);
  const stateMock = dataModule(`// ${instance++}
    import React from ${JSON.stringify(import.meta.resolve('react'))}; export default React;
    export const changes = []; let index = 0;
    export const useState = () => {const slot = index++; return [slot === 0 ? '' : ${JSON.stringify(title)}, value => changes.push([slot,value])];};`);
  let code = source;
  for (const [specifier, replacement] of Object.entries({react:stateMock, '@tanstack/react-query':queryMock, 'lucide-react':import.meta.resolve('lucide-react'), '../api/client':apiMock, '../utils/apiErrors':helper})) {
    code = code.replaceAll(`'${specifier}'`, JSON.stringify(replacement));
  }
  const {ReportsPage} = await import(dataModule(code));
  const element = ReportsPage();
  return {element, html:renderToStaticMarkup(element), mock:await import(queryMock), api:await import(apiMock), state:await import(stateMock)};
}
function nodes(node, type) {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(item => nodes(item,type));
  return [...(node.type === type ? [node] : []), ...nodes(node.props?.children,type)];
}

test('all export formats submit a trimmed custom title and a project snapshot', async () => {
  const {element,mock,api} = await page({title:'  December review  '});
  const buttons = nodes(element,'button');
  for (const button of buttons) button.props.onClick();
  assert.deepEqual(mock.calls.map(call => call.format), ['html','json','markdown']);
  for (const request of mock.calls) {
    assert.equal(request.title,'December review');
    assert.equal(request.projectId,'p1');
    await mock.configs[0].mutationFn(request);
  }
  assert.deepEqual(api.requests, ['html','json','markdown'].map(format => ['p1',{title:'December review',format}]));
  mock.configs[0].onSuccess({}, {projectId:'original-project'});
  assert.deepEqual(mock.invalidations,[{queryKey:['reports','original-project']}]);
});

test('blank input uses a bounded project title', async () => {
  for (const name of ['Lab','x'.repeat(255)]) {
    const {element,mock} = await page({title:'   ',projects:[{id:'p1',name}]});
    nodes(element,'button')[0].props.onClick();
    assert.equal(mock.calls[0].title,`${name} Assessment`.slice(0,255));
  }
});

test('title control is labeled, length limited, and safely escapes markup', async () => {
  const {html,element,state} = await page({title:'<script>alert(1)</script>'});
  const input = nodes(element,'input')[0];
  assert.equal(input.props.maxLength,255);
  assert.match(html,/for="report-title"/);
  assert.match(html,/aria-describedby="report-title-help"/);
  assert.doesNotMatch(html,/<script>/);
  input.props.onChange({target:{value:'New review'}});
  nodes(element,'select')[0].props.onChange({target:{value:'p2'}});
  assert.deepEqual(state.changes,[[1,'New review'],[0,'p2'],[1,'']]);
});

test('pending generation locks project, title and export controls and identifies the format', async () => {
  const {element,html} = await page({mutation:{isPending:true,variables:{format:'json'}}});
  for (const type of ['select','input','button']) assert.ok(nodes(element,type).every(node => node.props.disabled));
  assert.equal((html.match(/Generating\.\.\./g) || []).length,1);
});

test('no projects disables generation and title entry', async () => {
  const {element} = await page({projects:[]});
  assert.ok(nodes(element,'button').every(node => node.props.disabled));
  assert.ok(nodes(element,'input')[0].props.disabled);
});
