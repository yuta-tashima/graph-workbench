// Read-only dogfooding with a temporary copy of Graph Workbench itself.
// A deliberately small, manually selected design slice, not an accuracy benchmark.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
import {ProjectStore,sha} from '../src/store.mjs';import {analyzeCode} from '../src/analyze.mjs';import {canonical} from '../src/core.mjs';import {createTask,checkTask} from '../src/planning.mjs';
const source=fileURLToPath(new URL('../src/',import.meta.url)),root=fs.mkdtempSync(path.join(os.tmpdir(),'gw-dogfood-'));
try{
 fs.cpSync(source,path.join(root,'src'),{recursive:true});fs.mkdirSync(path.join(root,'graphs'));
 const s=new ProjectStore({root,allowWrite:true}),observed=analyzeCode(s);
 const wanted=[['n-create-task','createTask','src/planning.mjs'],['n-check-scope','scopeSpecification','src/planning-core.mjs'],['n-check-task','checkTask','src/planning.mjs'],['n-preview','previewAnalysis','src/observation.mjs']];
 const nodes=wanted.map(([id,symbol])=>({id,label:symbol,kind:'function'}));
 const links=wanted.map(([id,symbol,file],i)=>{const hit=observed.links.filter(l=>l.target.kind==='node'&&l.path===file&&l.symbol===symbol);assert.equal(hit.length,1,`one source anchor: ${symbol}`);return {...hit[0],id:'l-'+(i+1),target:{kind:'node',id}}});
 const edges=[{id:'e-task-scope',kind:'call',source:{nodeId:'n-create-task'},target:{nodeId:'n-check-scope'}},{id:'e-check-preview',kind:'call',source:{nodeId:'n-check-task'},target:{nodeId:'n-preview'}}];
 const design={schemaVersion:'0.1',graphId:'self-check',role:'design',title:'Graph Workbench P3 指示・検証モジュール',nodes,edges,links,constraints:[{id:'c-specification',target:{kind:'node',id:'n-create-task'},statement:'実装指示は対象仕様を構築する',rule:{type:'required-relation',edgeKind:'call',sourceNodeId:'n-create-task',targetNodeId:'n-check-scope'}}]};
 s.init(design);const task=createTask(s,{nodeIds:['n-create-task','n-check-task'],goal:'既存の計画機能を確認する'});
 const before=checkTask(s,task);assert.equal(before.observationMode,'fresh-preview');assert.equal(before.blockers.length,0);assert.equal(before.status,'review-required');assert.equal(before.comparison.edges.filter(e=>e.status==='observed').length,2);
 const p=path.join(root,'src/planning.mjs'),content=fs.readFileSync(p,'utf8'),mutated=content.replace('const specification=scopeSpecification(s.graph,nodeIds)','const specification=unresolvedSpecification(s.graph,nodeIds)');assert.notEqual(mutated,content);fs.writeFileSync(p,mutated);
 const refreshed=s.load().graph;for(const l of refreshed.links)if(l.path==='src/planning.mjs')l.sha256=sha(mutated);fs.writeFileSync(path.join(root,s.file),canonical(refreshed));
 const after=checkTask(s,task);assert.equal(after.status,'blocked');assert.ok(after.blockers.some(x=>x.type==='CALL_NOT_CONFIRMED'&&x.id==='e-task-scope'));assert.ok(after.blockers.some(x=>x.type==='REQUIRED_CALL_NOT_CONFIRMED'));
 console.log(JSON.stringify({actualGraph:{files:observed.attrs.analysis.parsedFiles,nodes:observed.nodes.length,edges:observed.edges.length,resolved:observed.attrs.analysis.resolvedCalls,unresolved:observed.attrs.analysis.unresolvedCalls,parseDiagnostics:observed.attrs.analysis.diagnostics.length},designSlice:{nodes:wanted.length,directCalls:edges.length},before:{status:before.status,staticConfirmed:before.comparison.edges.filter(e=>e.status==='observed').length,blockers:before.blockers.length},afterTemporaryMutation:{status:after.status,blockers:after.blockers}},null,2))
}finally{fs.rmSync(root,{recursive:true,force:true})}
