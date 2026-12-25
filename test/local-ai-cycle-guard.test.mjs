import test from 'node:test';import assert from 'node:assert/strict';import {candidateIssues} from '../scripts/local-ai-cycle-guard.mjs';
const valid={newFunction:"function notifyCustomer(order) { return {...order, notification: {event: 'order.accepted'}}; }",replacementLine:'return notifyCustomer(saveOrder(input));'};
test('synthetic cycle guard accepts only pure notification-marker shape and original save call',()=>{assert.deepEqual(candidateIssues(valid),[])});
test('real rejected model candidate: nesting response and bypassing save call are both rejected',()=>{
 const original={newFunction:'function notifyCustomer(order) {\n  return {\n    original: order,\n    notification: { event: "order.accepted" }\n  };\n}',replacementLine:'return notifyCustomer({status: "accepted", items: input.items});'};
 assert.deepEqual(candidateIssues(original),['NOTIFY_RESULT_SHAPE_NOT_PRESERVED','SAVE_ORDER_CALL_NOT_PRESERVED']);
});
test('guard rejects unexpected code, fields, malformed types and direct side effects',()=>{
 for(const c of [{...valid,extra:true},null,[],{...valid,newFunction:4}])assert.deepEqual(candidateIssues(c),['INVALID_CANDIDATE']);
 assert.ok(candidateIssues({...valid,newFunction:valid.newFunction.replace('return','fetch("https://example.invalid"); return')}).includes('NOTIFY_RESULT_SHAPE_NOT_PRESERVED'));
 assert.ok(candidateIssues({...valid,replacementLine:'return notifyCustomer(saveOrder(input)); require("fs")'}).includes('SAVE_ORDER_CALL_NOT_PRESERVED'));
});
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';
import {ProjectStore,DEMO_ROOT} from '../src/store.mjs';
import {createTask,checkTask} from '../src/planning.mjs';
import {previewAnalysis} from '../src/observation.mjs';
test('static graph verification catches the actual rejected model bypassing the existing save call, without executing model code',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'gw-reject-static-'));fs.cpSync(DEMO_ROOT,root,{recursive:true});t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const s=new ProjectStore({root,allowWrite:true}),before=s.load();
 s.apply({baseSha256:before.baseSha256,operations:[
  {op:'add',collection:'nodes',value:{id:'n-order-notify',label:'Notify Customer',kind:'function',parentId:'n-order'}},
  {op:'add',collection:'edges',value:{id:'n-create-to-notify',kind:'call',source:{nodeId:'n-create'},target:{nodeId:'n-order-notify'}}},
  {op:'add',collection:'links',value:{id:'l-notify-source',target:{kind:'node',id:'n-order-notify'},role:'source',path:'src/order.js',language:'javascript',symbol:'notifyCustomer'}}
 ]});
 const task=createTask(s,{nodeIds:['n-create','n-order-notify'],paths:['src'],goal:'preserve existing save and add mock notification'});
 const p=path.join(root,'src/order.js'),baseline=fs.readFileSync(p,'utf8');
 // Actual first candidate from the isolated model pilot; parse only, never execute it.
 fs.writeFileSync(p,baseline.replace('function createOrder(input) {','function notifyCustomer(order) {\n  return {\n    original: order,\n    notification: { event: "order.accepted" }\n  };\n}\nfunction createOrder(input) {').replace('return saveOrder(input);','return notifyCustomer({status: "accepted", items: input.items});'));
 const current=s.load(),obs=previewAnalysis(s,{paths:['src']}).observed.graph;
 const operations=current.graph.links.filter(l=>l.path==='src/order.js'&&l.symbol).map(l=>{
  const matches=obs.links.filter(x=>x.role==='source'&&x.target.kind==='node'&&x.path===l.path&&x.symbol===l.symbol);assert.equal(matches.length,1);
  return {op:'replace',collection:'links',id:l.id,value:{...l,span:matches[0].span,sha256:matches[0].sha256}}
 });
 s.apply({baseSha256:current.baseSha256,operations});
 const checked=checkTask(s,task);assert.equal(checked.status,'blocked');assert.ok(checked.blockers.some(b=>b.type==='CALL_NOT_CONFIRMED'&&b.id==='e-save'));
 assert.ok(checked.comparison.edges.some(e=>e.designId==='n-create-to-notify'&&e.status==='observed'));
 assert.ok(checked.currentLinks.every(l=>l.status==='matched'));
});
