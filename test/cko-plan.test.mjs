import test from 'node:test';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {projectCkoPlan,ckoPlanDigest as digest} from '../src/cko-plan.mjs';import {diff,projection} from '../src/core.mjs';
const h=digest('synthetic');
const fix=()=>{
 const goal={schema:'cko-goal-contract/v2',id:'fixture-plan',scope:{project_id:'sample',session_id:'fixture',checkpoint_digest:h,source_digest:h},goal:'PRIVATE GOAL',required_acceptance:['report-checked'],allowed_acceptance:['baseline-checked','repair-checked','report-checked'],constraints:['PRIVATE CONSTRAINT'],limits:{max_attempts:5,max_local_calls:2,external_micros:0}};
 const n=(id,acceptance,depends_on,methods)=>({order:{schema:'cko-work-order/v1',id,project:'sample',goal:'PRIVATE '+id,actions:methods.map(m=>m.action),acceptance,max_attempts:methods.reduce((s,m)=>s+m.max_attempts,0)},depends_on,acceptance_digest:h,methods});
 const m=(action,max_attempts)=>({action,max_attempts});
 return bound({schema:'cko-work-plan/v2',goal,proposal:{schema:'cko-work-plan-proposal/v2',version:1,nodes:[n('baseline','baseline-checked',[],[m('baseline',1)]),n('repair','repair-checked',['baseline'],[m('local-proposal',2),m('rule-fallback',1)]),n('report','report-checked',['repair'],[m('report',1)])]},capabilities_digest:h,review_required:true,dispatch_authorized:false,external_transfer_authorized:false});
};
function bound(p){const {plan_digest,...body}=p;return {...body,plan_digest:digest(body)}}
function receipt(p){const row=(id,methods)=>({id,status:'accepted',receipt_digest:digest(id),node_status:'complete',attempts:methods.reduce((s,m)=>s+m.attempts,0),local_call_reservations:methods.reduce((s,m)=>s+m.local_call_reservations,0),method_attempts:methods});const m=(action,attempts,local_call_reservations)=>({action,attempts,local_call_reservations});return {plan_digest:p.plan_digest,status:'complete',current:null,attempts:5,local_call_reservations:2,dispatch_authorized:false,external_transfer_authorized:false,receipts:[row('baseline',[m('baseline',1,0)]),row('repair',[m('local-proposal',2,2),m('rule-fallback',1,0)]),row('report',[m('report',1,0)])],ignored:'PRIVATE RECEIPT BODY'}}
test('CKO v2 plan projection preserves directed prerequisites, nested ordered methods and budget, no free text by default',()=>{
 const p=fix(),g=projectCkoPlan(p);assert.equal(g.nodes.length,8);assert.equal(g.edges.length,3);assert.equal(g.attrs.planDigest,p.plan_digest);assert.equal(g.attrs.visibility,'private');assert.equal(g.attrs.dispatchAuthorized,false);
 assert.equal(projection(g).nodes.length,4);const t=g.nodes.find(n=>n.attrs?.ckoTaskId==='repair');assert.equal(projection(g,t.id).nodes.filter(n=>n.role==='local').length,2);
 assert.ok(g.edges.some(e=>e.kind==='transition'));assert.ok(!JSON.stringify(g).includes('PRIVATE'));
 const explicit=projectCkoPlan(p,{includeText:true});assert.ok(JSON.stringify(explicit).includes('PRIVATE GOAL'));
});
test('result projection binds same plan, retains stable graph and node IDs, actual result shown as reported only',()=>{
 const p=fix(),before=projectCkoPlan(p),after=projectCkoPlan(p,{receipt:receipt(p)});
 assert.equal(after.graphId,before.graphId);assert.deepEqual(after.nodes.map(n=>n.id),before.nodes.map(n=>n.id));assert.ok(!JSON.stringify(after).includes('PRIVATE'));
 const d=diff(before,after);assert.ok(d.collections.nodes.changed.length>0);assert.equal(d.collections.nodes.added.length,0);assert.equal(after.attrs.resultReported,true);assert.ok(after.nodes.some(n=>n.label.includes('受理（報告）')));
});
test('rejects modified digest, paid plan, cycle, unrelated task, wrong method order or missing completion',()=>{
 const p=fix();p.goal.goal='changed';assert.throws(()=>projectCkoPlan(p),{code:'CKO_PLAN_INPUT'});
 for(const change of [p=>p.goal.limits.external_micros=1,p=>p.proposal.nodes[0].depends_on=['report'],p=>p.proposal.nodes[1].methods.reverse(),p=>p.proposal.nodes.pop(),p=>p.dispatch_authorized=true,p=>p.proposal.nodes[1].depends_on=['missing'],p=>p.proposal.nodes[2].depends_on=[]]){
  const q=fix();change(q);assert.throws(()=>projectCkoPlan(bound(q)),{code:'CKO_PLAN_INPUT'});
 }
});
test('rejects receipt digest mismatch, unknown method, skipped method, accounting, incomplete completion or wrong dependency order',()=>{
 const p=fix();
 for(const change of [r=>r.plan_digest=digest('different'),r=>r.receipts[1].method_attempts[0].action='wrong',r=>{r.receipts[1].method_attempts[0].attempts=1;r.receipts[1].attempts=2;r.attempts=4},r=>r.attempts=4,r=>r.receipts.pop(),r=>r.receipts.reverse()]){
  const r=receipt(p);change(r);assert.throws(()=>projectCkoPlan(p,{receipt:r}),{code:'CKO_PLAN_INPUT'});
 }
});
test('older v1 projection never fabricates method sequencing',()=>{
 const p=fix();p.schema='cko-work-plan/v1';p.goal.schema='cko-goal-contract/v1';delete p.goal.limits.max_local_calls;p.proposal.schema='cko-work-plan-proposal/v1';
 for(const n of p.proposal.nodes){delete n.acceptance_digest;delete n.methods}
 const a=projectCkoPlan(bound(p));assert.equal(a.edges.filter(e=>e.kind==='transition').length,0);
});
test('CLI reads stdin and emits graph JSON, invalid input fails without echo',()=>{
 const cli=fileURLToPath(new URL('../scripts/cko-plan.mjs',import.meta.url));
 const p=spawnSync(process.execPath,[cli,'--plan','-'],{input:JSON.stringify(fix()),encoding:'utf8'});assert.equal(p.status,0,p.stderr);assert.equal(JSON.parse(p.stdout).attrs.visibility,'private');assert.ok(!p.stdout.includes('PRIVATE'));
 const invalid=spawnSync(process.execPath,[cli,'--plan','-'],{input:'{"secret":"PRIVATE"}',encoding:'utf8'});assert.equal(invalid.status,1);assert.ok(!invalid.stderr.includes('PRIVATE'));
});
