// Opt-in, two-stage local-only pilot. Uses a NEW disposable synthetic fixture, not a real project.
// Prepare: preview the recorded AI proposal + explicit fixture requirements, apply with host authorization,
// ask the installed local model for a code candidate. Finish: after manual review, apply only that candidate
// to the fixture, update graph anchors via MCP, check the task, execute independent tests and write evidence.
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {ProjectStore,DEMO_ROOT,sha} from '../src/store.mjs';
import {candidateIssues} from './local-ai-cycle-guard.mjs';
const cli=fileURLToPath(new URL('../src/mcp.mjs',import.meta.url));
const args=process.argv.slice(2),phase=args[0],output=path.resolve(args[2]||'.'),model=args[4];
if(!['prepare','review','finish'].includes(phase)||args[1]!=='--out'||!args[2]||(phase==='prepare'&&(args.length!==5||args[3]!=='--model'||!['qwen3.5:2b','qwen3.5:9b'].includes(model)))||(phase==='review'&&args.length!==3)||(phase==='finish'&&(args.length!==5||args[3]!=='--candidate-sha256'||!(/^[0-9a-f]{64}$/.test(args[4])))))throw Error('Usage: prepare --out NEW_DIRECTORY --model qwen3.5:2b|qwen3.5:9b | review --out DIRECTORY | finish --out DIRECTORY --candidate-sha256 REVIEWED_SHA256');
const fixture=path.join(output,'fixture'),codePath=path.join(fixture,'src/order.js'),candidatePath=path.join(output,'candidate.json'),journal=path.join(output,'prepared.json');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),write=(p,v)=>fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n',{flag:'wx'});
const rpc=(id,method,params={})=>({jsonrpc:'2.0',id,method,params});
function mcp(name,arguments_={},writeAllowed=false){
 const p=spawnSync(process.execPath,[cli,'--root',fixture,...(writeAllowed?['--write']:[]),'--tools',name],{encoding:'utf8',timeout:20000,input:[rpc(1,'initialize',{protocolVersion:'2025-11-25'}),{jsonrpc:'2.0',method:'notifications/initialized'},rpc(2,'tools/call',{name,arguments:arguments_})].map(x=>JSON.stringify(x)).join('\n')+'\n'});
 assert.equal(p.status,0,p.stderr);const r=JSON.parse(p.stdout.trim().split('\n').at(-1));if(r.error)throw Error(JSON.stringify(r.error));const v=JSON.parse(r.result.content[0].text);if(r.result.isError)throw Error(JSON.stringify(v));return v;
}
const recordedOperations=[
 {collection:'nodes',op:'add',value:{id:'n-order-notify',kind:'function',label:'Notify Customer',parentId:'n-order'}},
 {collection:'edges',op:'add',value:{id:'n-create-to-notify',kind:'call',source:{nodeId:'n-create'},target:{nodeId:'n-order-notify'}}}
];
const extra=[
 {collection:'links',op:'add',value:{id:'l-notify-source',target:{kind:'node',id:'n-order-notify'},role:'source',path:'src/order.js',language:'javascript',symbol:'notifyCustomer'}},
 {collection:'constraints',op:'add',value:{id:'c-notify-mock',target:{kind:'node',id:'n-create'},statement:'正常受注のみ結果に notification.event = "order.accepted" を付加。外部送信なし。入力不正・在庫不足では通知なし。',rule:{type:'required-relation',sourceNodeId:'n-create',targetNodeId:'n-order-notify',edgeKind:'call'}}}
];
const originalCode=fs.readFileSync(path.join(DEMO_ROOT,'src/order.js'),'utf8');
const originalGraph=sha(fs.readFileSync(path.join(DEMO_ROOT,'graphs/design.graph.json')));
const origin='http://127.0.0.1:11434';
async function request(route,body,ms=5000){const r=await fetch(origin+route,{redirect:'error',signal:AbortSignal.timeout(ms),...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});if(!r.ok)throw Error('Local model HTTP '+r.status);return r.json()}
const assertOriginal=()=>assert.equal(sha(fs.readFileSync(path.join(DEMO_ROOT,'graphs/design.graph.json'))),originalGraph);
const allowedOutput=()=>{assert.notEqual(output,path.resolve(DEMO_ROOT));assert.ok(!output.startsWith(path.resolve(DEMO_ROOT)+path.sep));assert.ok(!path.resolve(DEMO_ROOT).startsWith(output+path.sep));};
function sourceCandidate(c){
 assert.equal(typeof c.newFunction,'string');assert.equal(typeof c.replacementLine,'string');assert.ok(c.newFunction.length<700&&c.replacementLine.length<200);
 assert.deepEqual(Object.keys(c).sort(),['newFunction','replacementLine']);assert.ok(c.newFunction.startsWith('function notifyCustomer('));
 assert.equal(originalCode.split('function createOrder(input) {').length,2);assert.equal(originalCode.split('return saveOrder(input);').length,2);
 return originalCode.replace('function createOrder(input) {',()=>c.newFunction.trim()+'\nfunction createOrder(input) {').replace('return saveOrder(input);',()=>c.replacementLine.trim())
}
async function prepare(){
 allowedOutput();assert.ok(!fs.existsSync(output),'output directory must be new');
 const tags=await request('/api/tags');assert.ok(tags.models.some(x=>x.name===model||x.model===model),'Installed model required');assert.equal((await request('/api/ps')).models.length,0,'Another model is resident; stop pilot');
 fs.mkdirSync(output,{recursive:false});fs.cpSync(DEMO_ROOT,fixture,{recursive:true});
 const base=mcp('graph_get');assert.equal(base.baseSha256,originalGraph);
 // The previous actual model chose both IDs and label. No fresh model graph output is invented here.
 const proposal={baseSha256:base.baseSha256,operations:recordedOperations};const first=mcp('graph_patch_preview',proposal);assert.equal(mcp('graph_get').baseSha256,base.baseSha256);
 const approved={baseSha256:base.baseSha256,operations:[...recordedOperations,...extra]};
 const review=mcp('graph_patch_preview',approved);assert.equal(mcp('graph_get').baseSha256,base.baseSha256);
 assert.throws(()=>mcp('graph_patch_apply',approved),/unavailable|Unknown tool/i);
 const applied=mcp('graph_patch_apply',approved,true);assert.equal(applied.baseSha256,review.nextSha256);
 const task=mcp('graph_task_create',{nodeIds:['n-create','n-order-notify'],goal:'Pure notification marker on accepted order only; never transmit externally',paths:['src']});
 const before=mcp('graph_task_check',{task});assert.equal(before.status,'blocked');
 assert.ok(before.blockers.some(b=>b.id==='n-create-to-notify'||b.id==='l-notify-source'));
 write(path.join(output,'model-graph-proposal.json'),proposal);write(path.join(output,'approved-fixture-patch.json'),approved);
 write(path.join(output,'task.json'),task);
 write(journal,{fixtureOnly:true,graphOrigin:'recorded actual local model proposal from RC3',hostSupplement:'source link and mock behavior constraint; fixture-only approval',baseSha256:base.baseSha256,proposalSha256:first.nextSha256,approvedSha256:applied.baseSha256,taskSha256:task.taskSha256,preCodeStatus:before.status,preCodeBlockers:before.blockers,sourceSha256:sha(originalCode)});
 const tool={type:'function',function:{name:'submit_code_candidate',description:'Submit the two JavaScript edits proposed for review. No file is written by this tool.',parameters:{type:'object',properties:{newFunction:{type:'string'},replacementLine:{type:'string'}},required:['newFunction','replacementLine'],additionalProperties:false}}};
 const spec={nodes:task.specification.nodes.filter(n=>['n-create','n-order-notify'].includes(n.id)).map(n=>({id:n.id,label:n.label,kind:n.kind})),edge:task.specification.edges.find(e=>e.id==='n-create-to-notify'),constraint:task.specification.constraints.find(c=>c.id==='c-notify-mock')};
 const r=await request('/api/chat',{model,stream:false,think:false,keep_alive:0,options:{num_ctx:4096,num_predict:400,temperature:0},messages:[{role:'user',content:'Implement the approved synthetic graph task below. Only propose 2 JS edits: newFunction is a pure function named notifyCustomer(order) returning an object with original order fields and notification: {event:"order.accepted"}. Never send a message or call any external API. replacementLine replaces "return saveOrder(input);" so the successful saved order is passed to notifyCustomer. Preserve all existing top-level order properties at the SAME LEVEL using object spread; DO NOT nest them in an original or order property. The existing graph requires createOrder to call saveOrder, so the replacement must call saveOrder(input) exactly once and pass its returned order to notifyCustomer, not synthesize another accepted object. Leave all other source lines unchanged, including empty and backorder behavior. Call submit_code_candidate exactly once.\nApproved graph task: '+JSON.stringify(spec)+'\nCurrent code:\n'+originalCode}],tools:[tool]},60000);
 const calls=r.message?.tool_calls||[];assert.equal(calls.length,1,'Expected one code candidate tool call');assert.equal(calls[0].function.name,'submit_code_candidate');
 const c=calls[0].function.arguments;const code=sourceCandidate(c);write(candidatePath,c);
 write(path.join(output,'model-usage.json'),{model,modelToolCalls:calls.length,promptTokens:r.prompt_eval_count??null,outputTokens:r.eval_count??null,candidateSha256:sha(fs.readFileSync(candidatePath)),candidateSourceSha256:sha(code)});
 assert.equal(fs.readFileSync(codePath,'utf8'),originalCode);assert.equal(mcp('graph_get').baseSha256,review.nextSha256);
 console.log(JSON.stringify({stage:'awaiting-code-review',out:output,graph:applied.baseSha256,preCodeBlockers:before.blockers.map(b=>b.id),candidate:c,candidateSha256:sha(fs.readFileSync(candidatePath)),usage:read(path.join(output,'model-usage.json'))},null,2));
}
function verifyFixtureFiles(){
 allowedOutput();
 for(const rel of ['fixture','fixture/src','fixture/tests','fixture/graphs','fixture/src/order.js','fixture/tests/order.test.js','fixture/package.json','fixture/graphs/design.graph.json','prepared.json','task.json','candidate.json','model-usage.json']){
  const p=path.join(output,rel),stat=fs.lstatSync(p);
  assert.ok(!stat.isSymbolicLink(),'Symbolic link not permitted: '+rel);
  assert.equal(fs.realpathSync(p),path.join(fs.realpathSync(output),rel),'Fixture path redirected: '+rel);
 }
 for(const rel of ['tests/order.test.js','package.json'])assert.deepEqual(fs.readFileSync(path.join(fixture,rel)),fs.readFileSync(path.join(DEMO_ROOT,rel)),'Fixture file changed: '+rel);
}
function review(){
 verifyFixtureFiles();const prepared=read(journal),c=read(candidatePath),issues=candidateIssues(c);
 assert.equal(mcp('graph_get').baseSha256,prepared.approvedSha256);assert.equal(fs.readFileSync(codePath,'utf8'),originalCode);
 console.log(JSON.stringify({stage:issues.length?'rejected':'ready-for-manual-review',issues,candidateSha256:sha(fs.readFileSync(candidatePath)),sourceUnchanged:true,graphUnchanged:true},null,2));if(issues.length)process.exitCode=2
}
async function finish(){
 verifyFixtureFiles();const prepared=read(journal),task=read(path.join(output,'task.json')),candidate=read(candidatePath);
 assert.equal(prepared.fixtureOnly,true);assert.equal(task.taskSha256,prepared.taskSha256);assert.equal(sha(fs.readFileSync(candidatePath)),args[4],'Candidate differs from reviewed hash');
 assert.equal(mcp('graph_get').baseSha256,prepared.approvedSha256);assert.equal(fs.readFileSync(codePath,'utf8'),originalCode);assert.equal(prepared.sourceSha256,sha(originalCode));
 const code=sourceCandidate(candidate);
 // Explicit manual review of the candidate hash is necessary. Additionally restrict the code AST to
 // the exact safe fixture-specific shapes, implemented in the host below (no arbitrary model code).
 assert.deepEqual(candidateIssues(candidate),[],'Candidate does not match the safe fixture requirements');
 assert.ok(!fs.existsSync(path.join(output,'evidence.json')));fs.writeFileSync(codePath,code);
 const stale=mcp('graph_task_check',{task});assert.equal(stale.status,'blocked');
 const current=mcp('graph_get'),analysis=mcp('graph_analyze_preview',{paths:['src']});
 const links=analysis.observed.graph.links.filter(l=>l.role==='source'&&l.target.kind==='node');
 const ops=current.graph.links.filter(l=>l.path==='src/order.js'&&l.symbol).map(l=>{const match=links.filter(x=>x.path===l.path&&x.symbol===l.symbol);assert.equal(match.length,1,l.id);return {op:'replace',collection:'links',id:l.id,value:{...l,span:match[0].span,sha256:match[0].sha256}}});
 const p={baseSha256:current.baseSha256,operations:ops},pv=mcp('graph_patch_preview',p);assert.equal(pv.diff.collections.nodes.changed.length,0);assert.equal(pv.diff.collections.edges.changed.length,0);mcp('graph_patch_apply',p,true);
 const check=mcp('graph_task_check',{task});assert.equal(check.status,'review-required',JSON.stringify(check.blockers));assert.equal(check.blockers.length,0);assert.ok(check.comparison.edges.some(e=>e.designId==='n-create-to-notify'&&e.status==='observed'));
 const run=(argv)=>{const p=spawnSync(process.execPath,argv,{cwd:fixture,encoding:'utf8',timeout:15000});assert.equal(p.status,0,p.stderr||p.stdout);return p.stdout};
 const originalTests=run(['--test','--test-reporter=tap','tests/order.test.js']);
 const independent=run(['-e','const assert=require("node:assert/strict");const {createOrder}=require("./src/order.js");const input={items:[{available:true}]};const result=createOrder(input);assert.deepEqual(result,{status:"accepted",items:input.items,notification:{event:"order.accepted"}});assert.deepEqual(createOrder({items:[{available:false}]}),{status:"backorder"});assert.throws(()=>createOrder({items:[]}),/empty/);assert.deepEqual(input,{items:[{available:true}]});console.log("4 independent checks passed")']);
 const validation=mcp('graph_validate');assert.ok(validation.links.every(l=>l.status==='matched'));
 const report={fixtureOnly:true,model:read(path.join(output,'model-usage.json')),prepared,postCodeStatus:check.status,blockedBefore:prepared.preCodeBlockers.length,blockedAfter:check.blockers.length,callObserved:true,anchorsMatched:validation.links.length,existingTestsPassed:/# pass 2/.test(originalTests),independentChecks:4,sourceSha256:sha(code),finalGraphSha256:validation.baseSha256,originalFixtureUnchanged:sha(fs.readFileSync(path.join(DEMO_ROOT,'graphs/design.graph.json')))===originalGraph,externalNotificationSent:false};
 assert.ok(report.existingTestsPassed);assert.match(independent,/4 independent checks passed/);
 write(path.join(output,'evidence.json'),report);console.log(JSON.stringify(report,null,2));
}
try{if(phase==='prepare')await prepare();else if(phase==='review')review();else await finish()}finally{assertOriginal()}
