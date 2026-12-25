// Offline viewer of the synthetic CKO fixture only, using the existing viewer.
import fs from 'node:fs';import {fileURLToPath} from 'node:url';import {sha} from '../src/store.mjs';import {assertGraph,projection,diff} from '../src/core.mjs';import {dotLayout} from '../src/layout.mjs';
const root=new URL('../',import.meta.url),read=p=>fs.readFileSync(new URL(p,root),'utf8');
const strip=s=>s.replace(/^import \{GRAPH_SCHEMA,PATCH_SCHEMA\} from '.+?';\n/m,'').replace(/^export /gm,'');
const get=(name,ref)=>{const file='examples/cko-plan-fixture/graphs/'+name+'.graph.json',raw=read(file),graph=assertGraph(JSON.parse(raw));if(graph.attrs?.source!=='cko-work-plan')throw Error('synthetic CKO graph expected');return {graph,ref,file,baseSha256:sha(raw)}};
const before=get('design','synthetic-before'),after=get('result','synthetic-after');
if(before.graph.attrs.planDigest!==after.graph.attrs.planDigest||before.graph.attrs.resultReported||!after.graph.attrs.resultReported)throw Error('fixture binding mismatch');diff(before.graph,after.graph);
const layouts={};for(const s of [before,after])for(const id of [null,...s.graph.nodes.filter(n=>s.graph.nodes.some(c=>c.parentId===n.id)).map(n=>n.id)]){const v=projection(s.graph,id),l=dotLayout(v);if(l.engine==='dot')layouts[JSON.stringify([v.nodes.map(n=>n.id),v.edges.map(e=>[e.id,e.source,e.target])])]=l}
const demo={before,after,sources:{},sourceHashes:{},layouts,observed:null};
let html=read('src/viewer-template.html').replace('id="observedView"','id="observedView" hidden').replace('サンプル変更案','模擬計画 → 模擬実行結果');
for(const [k,v] of Object.entries({SCHEMAS:strip(read('src/schemas.mjs')),CORE:strip(read('src/core.mjs')),DEMO:JSON.stringify(demo),VIEWER:read('src/viewer.js')}))html=html.replace('/*'+k+'*/',()=>v.replace(/<\/script/gi,'<\\/script'));
fs.writeFileSync(new URL('public/CKO-Plan-Sample.html',root),html);console.log('Built synthetic CKO plan sample');
