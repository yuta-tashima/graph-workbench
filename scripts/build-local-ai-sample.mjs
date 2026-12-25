// Reproducible offline viewer for the actual synthetic RC4 model-generated graph and code.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {sha,ProjectStore,DEMO_ROOT} from '../src/store.mjs';import {projection,diff} from '../src/core.mjs';import {dotLayout} from '../src/layout.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),read=p=>fs.readFileSync(path.join(root,p),'utf8'),strip=s=>s.replace(/^import \{GRAPH_SCHEMA,PATCH_SCHEMA\} from '.+?';\n/m,'').replace(/^export /gm,'');
const resultRoot=path.join(root,'examples/local-ai-result'),before={...new ProjectStore({root:DEMO_ROOT}).load(),ref:'before'},after={...new ProjectStore({root:resultRoot}).load(),ref:'after'};
const evidence=JSON.parse(read('examples/local-ai-result/evidence.json'));
if(evidence.fixtureOnly!==true||evidence.originalFixtureUnchanged!==true||before.baseSha256!==evidence.prepared.baseSha256||after.baseSha256!==evidence.finalGraphSha256||sha(fs.readFileSync(path.join(resultRoot,'src/order.js')))!==evidence.sourceSha256)throw Error('Synthetic result evidence mismatch');
const delta=diff(before.graph,after.graph);if(!delta.collections.nodes.added.includes('n-order-notify'))throw Error('Model proposal absent');
const sources={},sourceHashes={},layouts={};
for(const l of after.graph.links){const raw=fs.readFileSync(path.join(resultRoot,l.path));sources[l.path]=raw.toString('utf8');sourceHashes[l.path]=sha(raw)}
for(const state of [before,after])for(const id of [null,...state.graph.nodes.filter(n=>state.graph.nodes.some(c=>c.parentId===n.id)).map(n=>n.id)]){const v=projection(state.graph,id),l=dotLayout(v);if(l.engine==='dot')layouts[JSON.stringify([v.nodes.map(n=>n.id),v.edges.map(e=>[e.id,e.source,e.target])])]=l}
let html=read('src/viewer-template.html').replace('id="observedView"','id="observedView" hidden').replace('サンプル変更案','実AI試験：通知処理の追加');
const viewer=read('src/viewer.js').replace("live=DEMO.before;$('status').textContent='サンプル閲覧';render()","live=DEMO.before;scope='n-order';$('status').textContent='実AI試験：コード対応済み';render();$('comparison').click()");
for(const [k,v] of Object.entries({SCHEMAS:strip(read('src/schemas.mjs')),CORE:strip(read('src/core.mjs')),DEMO:JSON.stringify({before,after,sources,sourceHashes,layouts,observed:null}),VIEWER:viewer}))html=html.replace('/*'+k+'*/',()=>v.replace(/<\/script/gi,'<\\/script'));
fs.writeFileSync(path.join(root,'public/LocalAI-Cycle.html'),html);console.log('Built actual synthetic local AI result sample');
