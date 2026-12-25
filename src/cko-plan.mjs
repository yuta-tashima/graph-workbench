// Read-only projection of a CKO bounded work plan and optional reported result.
// Digest checks use the JSON canonicalization in CKO canonical-ir. A projection
// never authorizes execution, verifies the original journal, or proves approval.
import {createHash} from 'node:crypto';
import {GraphError,assertGraph} from './core.mjs';
const fail=m=>{throw new GraphError(m,'CKO_PLAN_INPUT',400)};
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,ks)=>obj(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==='string'&&/^[a-z][a-z0-9_-]{0,79}$/.test(x);
const hash=x=>typeof x==='string'&&/^sha256:[a-f0-9]{64}$/.test(x);
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const text=(x,max)=>typeof x==='string'&&x.trim().length>0&&Buffer.byteLength(x,'utf8')<=max&&!x.includes('\0');
const stable=x=>Array.isArray(x)?x.map(stable):obj(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
export const ckoPlanDigest=x=>'sha256:'+createHash('sha256').update(JSON.stringify(stable(x))).digest('hex');
const named=(a,max=32)=>Array.isArray(a)&&a.length>0&&a.length<=max&&a.every(id)&&new Set(a).size===a.length;
const safeKey=(prefix,...parts)=>prefix+'-'+createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,24);
function validatePacket(p){
 if(!exact(p,['schema','goal','proposal','capabilities_digest','review_required','dispatch_authorized','external_transfer_authorized','plan_digest'])||!['cko-work-plan/v1','cko-work-plan/v2'].includes(p.schema)||p.review_required!==true||p.dispatch_authorized!==false||p.external_transfer_authorized!==false||!hash(p.capabilities_digest)||!hash(p.plan_digest))fail('承認前のCKO計画パケットが必要です');
 const {plan_digest,...body}=p;if(ckoPlanDigest(body)!==plan_digest)fail('計画ハッシュが一致しません');
 const v2=p.schema.endsWith('/v2'),g=p.goal,b=p.proposal;
 if(!exact(g,['schema','id','scope','goal','required_acceptance','allowed_acceptance','constraints','limits'])||g.schema!=='cko-goal-contract/v'+(v2?2:1)||!id(g.id)||!text(g.goal,1000)||!named(g.required_acceptance)||!named(g.allowed_acceptance)||!g.required_acceptance.every(x=>g.allowed_acceptance.includes(x))||!Array.isArray(g.constraints)||g.constraints.length<1||g.constraints.length>12||!g.constraints.every(x=>text(x,300)))fail('計画目標が不正です');
 if(!exact(g.scope,['project_id','session_id','checkpoint_digest','source_digest'])||!id(g.scope.project_id)||!id(g.scope.session_id)||!hash(g.scope.checkpoint_digest)||!hash(g.scope.source_digest))fail('計画スコープが不正です');
 const lim=g.limits;if(!exact(lim,v2?['max_attempts','max_local_calls','external_micros']:['max_attempts','external_micros'])||!int(lim.max_attempts,1,64)||lim.external_micros!==0||v2&&!int(lim.max_local_calls,0,lim.max_attempts))fail('無償・有限の計画上限が必要です');
 if(!exact(b,['schema','version','nodes'])||b.schema!=='cko-work-plan-proposal/v'+(v2?2:1)||!int(b.version,1,Number.MAX_SAFE_INTEGER)||!Array.isArray(b.nodes)||b.nodes.length<1||b.nodes.length>16)fail('計画の頂点が不正です');
 const map=new Map(),acceptances=new Set();let total=0;
 for(const n of b.nodes){
  if(!exact(n,v2?['order','depends_on','acceptance_digest','methods']:['order','depends_on'])||!Array.isArray(n.depends_on)||n.depends_on.length>16||!n.depends_on.every(id)||new Set(n.depends_on).size!==n.depends_on.length)fail('計画依存関係が不正です');
  const o=n.order;if(!exact(o,['schema','id','project','goal','actions','acceptance','max_attempts'])||!id(o.id)||map.has(o.id)||!text(o.goal,500)||o.project!==g.scope.project_id||!id(o.acceptance)||acceptances.has(o.acceptance)||!g.allowed_acceptance.includes(o.acceptance)||!named(o.actions)||!int(o.max_attempts,1,10))fail('計画タスクが不正です');
  if(o.schema!=='cko-work-order/v1')fail('作業指示スキーマが不正です');
  if(v2){
   if(!hash(n.acceptance_digest)||!Array.isArray(n.methods)||n.methods.length!==o.actions.length||n.methods.some((m,i)=>!exact(m,['action','max_attempts'])||m.action!==o.actions[i]||!int(m.max_attempts,1,10))||n.methods.reduce((s,m)=>s+m.max_attempts,0)!==o.max_attempts)fail('手法の順序または上限が不正です');
  }
  total+=o.max_attempts;map.set(o.id,n);acceptances.add(o.acceptance);
 }
 if(total>lim.max_attempts||!g.required_acceptance.every(a=>acceptances.has(a)))fail('完了条件または試行上限が不正です');
 const visited=new Set(),active=new Set();function visit(x){if(visited.has(x))return;if(active.has(x)||!map.has(x))fail('計画依存関係の循環または欠落');active.add(x);for(const y of map.get(x).depends_on)visit(y);active.delete(x);visited.add(x)}
 for(const x of map.keys())visit(x);
 const needed=new Set();function add(x){if(needed.has(x))return;needed.add(x);for(const d of map.get(x).depends_on)add(d)}
 for(const n of map.values())if(g.required_acceptance.includes(n.order.acceptance))add(n.order.id);if(needed.size!==map.size)fail('完了条件に無関係な作業があります');
 return {v2,map,limits:lim};
}
function validateResult(p,v,r){
 if(r==null)return null;
 if(!obj(r)||r.plan_digest!==p.plan_digest||r.dispatch_authorized!==false||r.external_transfer_authorized!==false||!['ready','running','complete','held','approval-required','replan-required'].includes(r.status)||!Array.isArray(r.receipts)||r.receipts.length>v.map.size||!int(r.attempts,0,v.limits.max_attempts))fail('同一計画の実行結果が必要です');
 const receipts=new Map();let attempts=0,local=0;
 for(const x of r.receipts){
  const n=v.map.get(x?.id);
  if(!n||receipts.has(x.id)||!hash(x.receipt_digest)||!['accepted','rejected','uncertain'].includes(x.status)||!int(x.attempts,0,n.order.max_attempts)||x.status==='accepted'&&x.attempts===0||x.status==='rejected'&&x.attempts!==n.order.max_attempts||({complete:'accepted',limit:'rejected',blocked:'uncertain',approval_required:'uncertain'})[x.node_status]!==x.status)fail('作業結果の対応が不正です');
  for(const dep of n.depends_on)if(receipts.get(dep)?.status!=='accepted')fail('未受理の依存作業を含む実行結果');
  if(v.v2){
   if(!int(x.local_call_reservations,0,v.limits.max_local_calls)||!Array.isArray(x.method_attempts)||x.method_attempts.length!==n.methods.length||x.method_attempts.some((m,i)=>!obj(m)||m.action!==n.methods[i].action||!int(m.attempts,0,n.methods[i].max_attempts)||!int(m.local_call_reservations,0,v.limits.max_local_calls)))fail('手法の実行結果が不正です');
   let stop=false;for(let i=0;i<x.method_attempts.length;i++){const m=x.method_attempts[i];if(stop&&m.attempts>0)fail('手法の実行順序が不正です');if(m.attempts<n.methods[i].max_attempts)stop=true}
   if(x.method_attempts.reduce((s,m)=>s+m.attempts,0)!==x.attempts||x.method_attempts.reduce((s,m)=>s+m.local_call_reservations,0)!==x.local_call_reservations)fail('試行・予約の集計不一致');
   local+=x.local_call_reservations;
  }
  attempts+=x.attempts;receipts.set(x.id,x);
 }
 if(attempts!==r.attempts||v.v2&&(!int(r.local_call_reservations,0,v.limits.max_local_calls)||local!==r.local_call_reservations)||r.status==='complete'&&(receipts.size!==v.map.size||[...receipts.values()].some(x=>x.status!=='accepted'))||r.current!==undefined&&r.current!==null&&!v.map.has(r.current))fail('計画結果の集計不一致');
 return {receipts,status:r.status,current:r.current??null,attempts,local};
}
const resultLabels={accepted:'受理（報告）',rejected:'不採用（報告）',uncertain:'不確定（報告）'};
export function projectCkoPlan(packet,{receipt=null,includeText=false}={}){
 const v=validatePacket(packet),r=validateResult(packet,v,receipt),g=packet.goal,lim=v.limits;
 if(typeof includeText!=='boolean')fail('includeTextが不正です');
 // Graph IDs stay stable across plan/result versions in the same CKO project/session/goal.
 const graphId=safeKey('cko-plan',g.scope.project_id,g.scope.session_id,g.id);
 const nodes=[{id:'plan-policy',label:'計画・承認条件',kind:'resource',description:[
  'CKOの計画を閲覧用に投影。Graph Workbenchは承認・実行・ジャーナル検証を行わない。',
  '計画ダイジェスト: '+packet.plan_digest,'最大試行: '+lim.max_attempts,'外部費用上限: 0 micros',
  ...(v.v2?['ローカル呼出し上限: '+lim.max_local_calls]:[]),...(includeText?['目標: '+g.goal,...g.constraints.map(x=>'制約: '+x)]:['自由記述の目標・制約は省略。']),
  ...(r?['報告状態: '+r.status,'確定receiptの試行数: '+r.attempts,...(v.v2?['ローカル呼出し予約数（実呼出し数ではない）: '+r.local]:[])]:['実行結果なし。承認は別途CKO側で必要。'])
 ].join('\n'),attrs:{planDigest:packet.plan_digest,reviewRequired:true,dispatchAuthorized:false,resultReported:!!r}}],edges=[];
 const tid=x=>safeKey('task',x),mid=(x,a)=>safeKey('method',x,a);
 for(const n of v.map.values()){
  const o=n.order,reported=r?.receipts.get(o.id),status=reported?resultLabels[reported.status]:r?.current===o.id?'実行中/保留（報告）':'結果なし';
  const desc=[...(includeText?['目標: '+o.goal]:[]),'完了条件ID: '+o.acceptance,'最大試行: '+o.max_attempts,'状態: '+status,...(reported?['試行: '+reported.attempts,'receipt digest: '+reported.receipt_digest]:[])].join('\n');
  nodes.push({id:tid(o.id),label:o.id+(reported?' · '+resultLabels[reported.status]:''),kind:'activity',description:desc,attrs:{ckoTaskId:o.id,maxAttempts:o.max_attempts,acceptance:o.acceptance,resultStatus:reported?.status??null,...(v.v2?{acceptanceDigest:n.acceptance_digest}:{})}});
  for(const d of n.depends_on)edges.push({id:safeKey('depends',d,o.id),source:{nodeId:tid(d)},target:{nodeId:tid(o.id)},kind:'dependency',label:'先行作業の受理'});
  if(v.v2){
   let prior=null;
   for(const [i,m] of n.methods.entries()){
    const x=reported?.method_attempts[i],label=m.action+(x?' · '+x.attempts+'/'+m.max_attempts:'');
    nodes.push({id:mid(o.id,m.action),parentId:tid(o.id),label,kind:'operation',description:['手法優先順位: '+(i+1),'最大試行: '+m.max_attempts,...(x?['報告された試行: '+x.attempts,'ローカル呼出し予約数: '+x.local_call_reservations]:[])].join('\n'),attrs:{method:m.action,maxAttempts:m.max_attempts,priority:i+1,...(x?{reportedAttempts:x.attempts}:{})}});
    if(prior)edges.push({id:safeKey('method-next',o.id,prior,m.action),source:{nodeId:mid(o.id,prior)},target:{nodeId:mid(o.id,m.action)},kind:'transition',label:'既知の不採用が上限に達した場合',condition:'不確定な結果や承認期限切れでは進まない。'});
    prior=m.action;
   }
  }else{
   for(const a of o.actions)nodes.push({id:mid(o.id,a),parentId:tid(o.id),label:a,kind:'operation',description:'許可候補の手法。v1では実行優先順をこの表示で断定しない。',attrs:{method:a}});
  }
 }
 return assertGraph({schemaVersion:'0.1',graphId,title:'CKO計画（ローカル閲覧用・'+(r?'実行結果報告':'実行前')+'）',role:'design',nodes,edges,links:[],attrs:{visibility:'private',source:'cko-work-plan',planDigest:packet.plan_digest,resultReported:!!r,dispatchAuthorized:false,externalTransferAuthorized:false,includeText}});
}
