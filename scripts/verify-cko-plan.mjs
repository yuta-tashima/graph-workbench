// Opt-in operation on a trusted local checkout of the CKO harness.
// Synthetic fixture only; no real user archive, provider, application, or production job.
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';
import {projectCkoPlan,ckoPlanDigest} from '../src/cko-plan.mjs';import {canonical,diff} from '../src/core.mjs';
const args=process.argv.slice(2),i=args.indexOf('--harness'),o=args.indexOf('--out');
if(i<0||!args[i+1])throw Error('explicit trusted local --harness path required');
const root=path.resolve(args[i+1]),dest=o<0?fs.mkdtempSync(path.join(os.tmpdir(),'gw-cko-plan-')):path.resolve(args[o+1]);if(o>=0)fs.mkdirSync(dest);
const {generateMethodWorkPlan,runApprovedWorkPlan}=await import(pathToFileURL(path.join(root,'lib/work-order.mjs')).href);
const {irHash}=await import(pathToFileURL(path.join(root,'lib/canonical-ir.mjs')).href);
const source='Synthetic Graph Workbench and CKO review projection, no real project data';
const scope={project_id:'graph-fixture',session_id:'synthetic-bridge',checkpoint_digest:irHash({source}),source_digest:irHash(source)};
const method=(action,max_attempts,local_calls_per_attempt=0)=>({action,max_attempts,local_calls_per_attempt,external_micros_per_attempt:0});
const cap=(acceptance,methods)=>({acceptance,acceptance_digest:irHash({rubric:acceptance,version:1}),actions:methods.map(m=>m.action),max_attempts:methods.reduce((s,m)=>s+m.max_attempts,0),methods});
const capabilities=[cap('baseline-checked',[method('baseline',1)]),cap('repair-checked',[method('local-proposal',2,1),method('rule-fallback',1)]),cap('report-checked',[method('report',1)])];
const goal={schema:'cko-goal-contract/v2',id:'graph-workbench-review',scope,goal:'Check baseline, propose a repair, report verification.',required_acceptance:['report-checked'],allowed_acceptance:capabilities.map(c=>c.acceptance),constraints:['Synthetic fixture only','No actual provider call or external fee'],limits:{max_attempts:5,max_local_calls:2,external_micros:0}};
const task=(id,acceptance,depends_on,methods)=>({id,goal:'Complete '+id+' using reviewed methods',acceptance,depends_on,methods:methods.map(({action,max_attempts})=>({action,max_attempts}))});
const intent={schema:'cko-method-plan-intent/v1',version:1,tasks:[task('baseline','baseline-checked',[],capabilities[0].methods),task('repair','repair-checked',['baseline'],capabilities[1].methods),task('report','report-checked',['repair'],capabilities[2].methods)]};
const packet=generateMethodWorkPlan({goal,intent,capabilities,source});
const {plan_digest,...body}=packet;assert.equal(ckoPlanDigest(body),plan_digest);
const before=projectCkoPlan(packet,{includeText:true});
const calls=[];const fixed=(i,actions,verify)=>({acceptance_digest:capabilities[i].acceptance_digest,actions,verify});
const adapters={
 'baseline-checked':fixed(0,{baseline:()=>{calls.push('baseline');return true}},(_ctx,r)=>r===true),
 'repair-checked':fixed(1,{'local-proposal':()=>{calls.push('local-proposal');return {ok:false}},'rule-fallback':()=>{calls.push('rule-fallback');return {ok:true}}},(_ctx,r)=>r.ok),
 'report-checked':fixed(2,{report:()=>{calls.push('report');return true}},(_ctx,r)=>r===true)
};
const at=Date.now(),base={root:path.join(dest,'fixture-journal'),packet,source,capabilities,adapters,clock:()=>at};
const withheld=await runApprovedWorkPlan({...base,approval:null});assert.equal(withheld.status,'approval-required');assert.equal(calls.length,0);
// Explicit synthetic approval for fixture adapters only.
const approval={approval_id:'synthetic-review',task_id:packet.goal.id,input_hash:plan_digest,scope:'bounded-work-plan-method/v2',limits:goal.limits,expires_at:new Date(at+60000).toISOString(),approver:'fixture-review',decision:'approved'};
const done=await runApprovedWorkPlan({...base,approval});assert.equal(done.status,'complete');
assert.deepEqual(calls,['baseline','local-proposal','local-proposal','rule-fallback','report']);assert.deepEqual(await runApprovedWorkPlan({...base,approval}),done);assert.equal(calls.length,5);
const after=projectCkoPlan(packet,{receipt:done,includeText:true}),delta=diff(before,after);assert.equal(before.graphId,after.graphId);assert.equal(delta.collections.nodes.added.length,0);assert.ok(delta.collections.nodes.changed.length>0);
// Synthetic projections only; do not save user CKO records/credentials.
fs.writeFileSync(path.join(dest,'plan.graph.json'),canonical(before),{flag:'wx'});fs.writeFileSync(path.join(dest,'result.graph.json'),canonical(after),{flag:'wx'});
const summary={synthetic:true,planDigestMatched:true,noApprovalDispatch:0,fixtureStatus:done.status,fixtureActions:calls.length,reportedLocalReservations:done.local_call_reservations,actualModelCalls:0,replayExtraActions:0,nodes:before.nodes.length,edges:before.edges.length,changedNodes:delta.collections.nodes.changed.length};
fs.writeFileSync(path.join(dest,'summary.json'),JSON.stringify(summary,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(summary,null,2));
