// End-to-end contract test: actual stdio MCP process, preview/apply, code edit in temp
// fixture, source anchors, static verification, behavior tests, Git and live viewer.
// The private human approval is simulated explicitly; no external AI/model calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {DEMO_ROOT,ProjectStore,sha} from '../src/store.mjs';
import {createServer} from '../src/server.mjs';
import {openViewer} from './helpers/viewer-dom.mjs';
const mcp=fileURLToPath(new URL('../src/mcp.mjs',import.meta.url));
const viewer=fileURLToPath(new URL('../public/GraphWorkbench.html',import.meta.url));
function processRun(cmd,args,opts={}){
 const p=spawnSync(cmd,args,{encoding:'utf8',maxBuffer:8*1024*1024,timeout:40000,...opts});
 assert.equal(p.status,0,p.error?.message||p.stderr||p.stdout);
 return p.stdout;
}
function invoke(root,name,args={},write=false){
 const lines=[
 {jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25'}},
 {jsonrpc:'2.0',method:'notifications/initialized'},
 {jsonrpc:'2.0',id:2,method:name==='tools/list'?'tools/list':'tools/call',...(name==='tools/list'?{}:{params:{name,arguments:args}})}
 ];
 const out=processRun(process.execPath,[mcp,'--root',root,...(write?['--write']:[])],{input:lines.map(x=>JSON.stringify(x)).join('\n')+'\n'});
 const r=out.trim().split('\n').map(s=>JSON.parse(s)).find(s=>s.id===2);
 if(r.error)return {error:r.error};
 if(name==='tools/list')return {result:r.result};
 const value=JSON.parse(r.result.content[0].text);return r.result.isError?{error:value}:{result:value};
}
function ok(r){assert.ok(!r.error,JSON.stringify(r.error));return r.result}
test('AI-directed revision loop: real MCP, temporary project, viewer, design contract and execution',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'gw-cycle-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.cpSync(DEMO_ROOT,root,{recursive:true});
 const store=new ProjectStore({root}),git=(...args)=>processRun('git',['-C',root,...args]).trim();
 git('init','-q');git('add','.');git('-c','user.name=Graph test','-c','user.email=fixture@example.invalid','commit','-qm','baseline');
 const head=git('rev-parse','HEAD'),codePath=path.join(root,'src/order.js'),baselineCode=fs.readFileSync(codePath);
 const {server,readToken}=createServer({root});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const url='http://127.0.0.1:'+server.address().port;
 const requests=[];let poll;
 const v=openViewer(fs.readFileSync(viewer,'utf8'),{location:{protocol:'http:',hostname:'127.0.0.1'},fetch:(route,options)=>{requests.push({route,method:options.method||'GET'});return fetch(url+route,options)},setInterval:fn=>{poll=fn;return 0}});
 v.ids.get('token').value=readToken;v.ids.get('connect').click();
 const wait=async predicate=>{for(let i=0;i<100;i++){if(predicate())return;await new Promise(r=>setTimeout(r,25))}throw Error('viewer state timeout')};
 await wait(()=>!!v.node('n-order'));v.node('n-order').click();assert.ok(v.node('n-create'));assert.equal(v.node('n-audit'),undefined);
 // A simulated user's approved requirement: accepted orders have an audit marker;
 // invalid or backordered requests do not. No durable auditing is claimed.
 const before=ok(invoke(root,'graph_get'));
 const plan={baseSha256:before.baseSha256,operations:[
  {op:'add',collection:'nodes',value:{id:'n-audit',label:'受注監査情報付与',kind:'function',parentId:'n-order',description:'正常に受注した結果に監査用のイベント種別を付与する。永続監査ログではない。'}},
  {op:'add',collection:'edges',value:{id:'e-audit',kind:'call',label:'正常受注の結果に監査情報を付与',source:{nodeId:'n-create'},target:{nodeId:'n-audit'},condition:'在庫あり、保存結果が正常'}},
  {op:'add',collection:'links',value:{id:'l-audit',target:{kind:'node',id:'n-audit'},role:'source',path:'src/order.js',language:'javascript',symbol:'recordAudit'}},
  {op:'add',collection:'constraints',value:{id:'c-audit',target:{kind:'node',id:'n-create'},statement:'正常受注の結果に監査情報を付ける。無効入力・在庫不足は対象外。実行条件はテストで検証。',rule:{type:'required-relation',sourceNodeId:'n-create',targetNodeId:'n-audit',edgeKind:'call'}}}
 ]};
 const list=ok(invoke(root,'tools/list')).tools;
 assert.ok(!list.some(x=>x.name==='graph_patch_apply'));
 const preview=ok(invoke(root,'graph_patch_preview',plan));
 assert.equal(store.load().baseSha256,before.baseSha256);
 const impact=ok(invoke(root,'graph_impact_patch',plan));assert.ok(impact.nodes.some(x=>x.id==='n-audit'));
 assert.ok(invoke(root,'graph_patch_apply',plan).error); // read-only client cannot apply
 // Approval is a deliberately separate stage in this controlled fixture.
 assert.equal(preview.diff.collections.nodes.added[0],'n-audit');
 const approvedPreview=preview.nextSha256;
 const applied=ok(invoke(root,'graph_patch_apply',plan,true));assert.equal(applied.baseSha256,approvedPreview);
 assert.equal(invoke(root,'graph_patch_apply',plan,true).error.code,'CONFLICT');
 assert.deepEqual(fs.readFileSync(codePath),baselineCode);
 await poll();await wait(()=>!!v.node('n-audit'));assert.match(v.ids.get('crumbs').textContent,/受注管理/);
 const task=ok(invoke(root,'graph_task_create',{nodeIds:['n-create','n-audit'],goal:'正常受注結果の監査情報付与',paths:['src']}));
 const missing=ok(invoke(root,'graph_task_check',{task}));
 assert.equal(missing.status,'blocked');assert.ok(missing.blockers.some(x=>x.id==='l-audit'));
 // The implementation edit is limited to this disposable fixture.
 const newCode=baselineCode.toString('utf8').replace('function createOrder(input) {','function recordAudit(order) {\n  return {...order, audit: {event: "order.accepted"}};\n}\nfunction createOrder(input) {').replace('return saveOrder(input);','return recordAudit(saveOrder(input));');
 assert.notEqual(newCode,baselineCode.toString('utf8'));fs.writeFileSync(codePath,newCode);
 const stale=ok(invoke(root,'graph_task_check',{task}));assert.equal(stale.status,'blocked');
 const current=ok(invoke(root,'graph_get')),analysis=ok(invoke(root,'graph_analyze_preview',{paths:['src']}));
 const sourceLinks=analysis.observed.graph.links.filter(x=>x.role==='source'&&x.target.kind==='node');
 const ops=current.graph.links.filter(l=>l.path==='src/order.js'&&l.symbol).map(l=>{
  const match=sourceLinks.filter(o=>o.path===l.path&&o.symbol===l.symbol);assert.equal(match.length,1,l.id);
  return {op:'replace',collection:'links',id:l.id,value:{...l,span:match[0].span,sha256:match[0].sha256}}
 });
 const anchorPatch={baseSha256:current.baseSha256,operations:ops},anchorPreview=ok(invoke(root,'graph_patch_preview',anchorPatch));
 assert.equal(anchorPreview.diff.collections.nodes.changed.length,0);assert.equal(anchorPreview.diff.collections.edges.changed.length,0);
 ok(invoke(root,'graph_patch_apply',anchorPatch,true));
 const result=ok(invoke(root,'graph_task_check',{task}));
 assert.equal(result.status,'review-required',JSON.stringify(result.blockers));assert.equal(result.blockers.length,0);
 assert.equal(result.designStatus,'anchor-or-format-changed');assert.ok(result.comparison.edges.some(e=>e.designId==='e-audit'&&e.status==='observed'));
 const observed=ok(invoke(root,'graph_analyze_preview',{paths:['src']}));
 ok(invoke(root,'graph_analyze_apply',{paths:['src'],expectedDesign:observed.designBaseSha256,expectedObserved:observed.observedBaseSha256,expectedPreview:observed.proposedSha256},true));
 // Run the example's own existing tests, then deliberate new executable checks.
 processRun(process.execPath,['--test',path.join(root,'tests/order.test.js')],{cwd:root});
 const executed=processRun(process.execPath,['-e',"const assert=require('node:assert/strict');const {createOrder}=require('./src/order.js');assert.equal(createOrder({items:[{available:true}]}).audit.event,'order.accepted');assert.equal(createOrder({items:[{available:false}]}).audit,undefined);assert.throws(()=>createOrder({items:[]}));console.log('3 behavior checks passed')"],{cwd:root});
 assert.match(executed,/3 behavior checks passed/);
 await poll();v.node('n-audit').click();await wait(()=>v.ids.get('side').textContent.includes('参照状態：一致'));assert.match(v.ids.get('side').textContent,/function recordAudit/);
 v.ids.get('closeSide').click();v.ids.get('comparison').click();v.ids.get('from').value=head;v.ids.get('to').value='worktree';await v.ids.get('compareLoad').click();
 await wait(()=>v.ids.get('footer').textContent.includes('頂点 +1'));assert.ok(v.node('n-audit'));v.modes[0].click();assert.equal(v.node('n-audit'),undefined);v.modes[1].click();assert.ok(v.node('n-audit'));v.ids.get('closeCompare').click();
 const delta=ok(invoke(root,'graph_diff',{from:head,to:'worktree'}));assert.ok(delta.diff.collections.nodes.added.includes('n-audit'));
 assert.equal(git('rev-parse','HEAD'),head);assert.ok(requests.every(x=>x.method==='GET'||x.route==='/v1/layout'));
 // A malformed external graph update must not erase the last valid view; restore afterwards.
 const file=path.join(root,'graphs/design.graph.json'),valid=fs.readFileSync(file);fs.writeFileSync(file,'{broken');await poll();assert.ok(v.node('n-audit'));assert.match(v.ids.get('notice').textContent,/更新失敗/);fs.writeFileSync(file,valid);await poll();assert.ok(v.node('n-audit'));assert.equal(v.ids.get('notice').hidden,true);
 console.log('cycle evidence: proposal -> denied read-only write -> approved apply -> stale conflict -> blocked pre-code -> source edit -> anchor update -> review-required -> existing + 3 behavioral checks -> live view + Git diff -> invalid update retained');
});
