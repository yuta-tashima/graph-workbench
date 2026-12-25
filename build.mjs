import {loadObserved} from './src/observation.mjs';
import './build-schemas.mjs';
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {sha,ProjectStore,DEMO_ROOT} from './src/store.mjs';import {projection} from './src/core.mjs';import {dotLayout} from './src/layout.mjs';
const self=fileURLToPath(new URL('.',import.meta.url)),read=p=>fs.readFileSync(path.join(self,p),'utf8'),strip=s=>s.replace(/^import \{GRAPH_SCHEMA,PATCH_SCHEMA\} from '.+?';\n/m,'').replace(/^export /gm,'');
const before=new ProjectStore({root:DEMO_ROOT}).load(),after=new ProjectStore({root:DEMO_ROOT,file:'graphs/proposed.graph.json'}).load(),sources={},sourceHashes={},layouts={};for(const l of [...before.graph.links,...after.graph.links]){const raw=fs.readFileSync(path.join(DEMO_ROOT,l.path));sources[l.path]=raw.toString('utf8');sourceHashes[l.path]=sha(raw)}
const store=new ProjectStore({root:DEMO_ROOT}),observed=loadObserved(store);
for(const l of observed.graph.links){ const raw=fs.readFileSync(path.join(DEMO_ROOT,l.path));sources[l.path]=raw.toString('utf8');sourceHashes[l.path]=sha(raw) }
for(const s of [before,after,observed])for(const id of [null,...s.graph.nodes.filter(n=>s.graph.nodes.some(x=>x.parentId===n.id)).map(n=>n.id)]){const v=projection(s.graph,id),layout=dotLayout(v);if(layout.engine==='dot')layouts[JSON.stringify([v.nodes.map(n=>n.id),v.edges.map(e=>[e.id,e.source,e.target])])]=layout}
const demo={before:{...before,ref:'sample-before'},after:{...after,ref:'sample-after'},sources,sourceHashes,layouts,observed};
let html=read('src/viewer-template.html');
for(const [key,content] of Object.entries({SCHEMAS:strip(read('src/schemas.mjs')),CORE:strip(read('src/core.mjs')),DEMO:JSON.stringify(demo),VIEWER:read('src/viewer.js')}))html=html.replace('/*'+key+'*/',()=>content.replace(/<\/script/gi,'<\\/script'));
fs.writeFileSync(path.join(self,'public/GraphWorkbench.html'),html);console.log('Built viewer with '+Object.keys(layouts).length+' sample layouts');
