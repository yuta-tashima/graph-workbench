import {GRAPH_SCHEMA,PATCH_SCHEMA} from './schemas.mjs';
export const COLLECTIONS=['nodes','edges','ports','links','constraints'];
export const clone=x=>JSON.parse(JSON.stringify(x));
export const own=(o,k)=>Object.hasOwn(o,k);
export const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
export class GraphError extends Error{constructor(message,code='INVALID',status=400,diagnostics=[]){super(message);this.code=code;this.status=status;this.diagnostics=diagnostics}}
export function diag(code,message,elementId,severity='error'){return {code,message,severity,...(elementId?{elementId}:{})}}
const cmp=(a,b)=>{const aa=Array.from(a,c=>c.codePointAt(0)),bb=Array.from(b,c=>c.codePointAt(0));for(let i=0;i<Math.min(aa.length,bb.length);i++)if(aa[i]!==bb[i])return aa[i]-bb[i];return aa.length-bb.length};
function stringify(v,indent=0,pretty=false){
 const pad=n=>' '.repeat(n),sep=pretty?',\n':',',prefix=pretty?'\n':'',suffix=pretty?'\n'+pad(indent):'';
 if(Array.isArray(v))return v.length?'['+prefix+v.map(x=>(pretty?pad(indent+2):'')+stringify(x,indent+2,pretty)).join(sep)+suffix+']':'[]';
 if(obj(v)){const keys=Object.keys(v).sort(cmp);return keys.length?'{'+prefix+keys.map(k=>(pretty?pad(indent+2):'')+JSON.stringify(k)+(pretty?': ':':')+stringify(v[k],indent+2,pretty)).join(sep)+suffix+'}':'{}'}
 return JSON.stringify(v)
}
export function canonical(g){const v=clone(g);for(const k of COLLECTIONS)if(v[k])v[k].sort((a,b)=>cmp(a.id,b.id));return stringify(v,0,true)+'\n'}
const same=(a,b)=>stringify(a)===stringify(b);
// Deliberately limited JSON Schema evaluator: keywords used by bundled schemas and tool input declarations.
export function schemaErrors(value,schema,root=schema,path='$'){
 const errs=[];
 function check(v,s,p){
  if(s.$ref){const key=s.$ref.split('/').at(-1);if(!own(root.$defs,key)){errs.push(p+': unknown schema reference');return}check(v,root.$defs[key],p);return}
  if(s.anyOf||s.oneOf){const choices=s.anyOf||s.oneOf;const count=choices.filter(c=>schemaErrors(v,c,root,p).length===0).length;if(s.oneOf?count!==1:count===0)errs.push(p+': does not match allowed shape');return}
  const type=s.type;const valid=type==='object'?obj(v):type==='array'?Array.isArray(v):type==='integer'?Number.isSafeInteger(v):type==='null'?v===null:type==='number'?typeof v==='number'&&Number.isFinite(v):type?typeof v===type:true;
  if(!valid){errs.push(p+': expected '+type);return}
  if(own(s,'const')&&!same(v,s.const))errs.push(p+': unexpected value');
  if(s.enum&&!s.enum.some(x=>same(v,x)))errs.push(p+': invalid option');
  if(typeof v==='string'){if(s.minLength!==undefined&&Array.from(v).length<s.minLength)errs.push(p+': too short');if(s.pattern&&!new RegExp(s.pattern,'u').test(v))errs.push(p+': invalid format')}
  if(typeof v==='number'){if(s.minimum!==undefined&&v<s.minimum)errs.push(p+': below minimum');if(s.maximum!==undefined&&v>s.maximum)errs.push(p+': above maximum')}
  if(Array.isArray(v)){if(s.minItems!==undefined&&v.length<s.minItems)errs.push(p+': too few items');if(s.uniqueItems&&new Set(v.map(x=>stringify(x))).size!==v.length)errs.push(p+': nonunique items');if(s.items)v.forEach((x,i)=>check(x,s.items,p+'/'+i))}
  if(obj(v)){for(const k of s.required||[])if(!own(v,k))errs.push(p+'/'+k+': required');for(const k of Object.keys(v)){if(s.properties&&own(s.properties,k))check(v[k],s.properties[k],p+'/'+k);else if(s.additionalProperties===false)errs.push(p+'/'+k+': unexpected key')}}
 }
 check(value,schema,path);return errs
}
export const pathAllowed=p=>typeof p==='string'&&p.length>0&&p.length<=500&&!/[\\:\x00-\x1f]/.test(p)&&p.split('/').every(s=>s&&s!=='.'&&s!=='..'&&!/[. ]$/.test(s)&&! /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s));
export function index(g){return Object.fromEntries(COLLECTIONS.map(k=>[k,new Map((g[k]||[]).map(n=>[n.id,n]))]))}
export function validate(g){
 const errs=schemaErrors(g,GRAPH_SCHEMA);if(errs.length)return errs.map(m=>diag('SCHEMA',m));
 const issues=[],seen=new Set();const add=(c,m,id)=>issues.push(diag(c,m,id));
 for(const k of COLLECTIONS)for(const x of g[k]||[]){if(seen.has(x.id))add('DUPLICATE_ID','IDが重複しています',x.id);seen.add(x.id)}
 const map=index(g),ns=map.nodes,ps=map.ports;
 function ancestry(id){const a=[],seen=new Set();while(id!==null&&id!==undefined){if(!ns.has(id))return {a,error:'MISSING_PARENT'};if(seen.has(id))return {a,error:'PARENT_CYCLE'};seen.add(id);a.push(id);id=ns.get(id).parentId}return {a}}
 for(const n of ns.values()){const a=ancestry(n.id);if(a.error)add(a.error,'親の参照が不正です',n.id)}
 function endpoint(ep,dir,owner){if(!ns.has(ep.nodeId))add('MISSING_ENDPOINT','端点が存在しません',owner);if(ep.portId){const p=ps.get(ep.portId);if(!p||p.nodeId!==ep.nodeId)add('PORT_OWNER','ポート所有者が一致しません',owner);else if(p.direction!==dir&&p.direction!=='inout')add('PORT_DIRECTION','ポートの方向が一致しません',owner)}}
 for(const p of ps.values()){if(!ns.has(p.nodeId))add('PORT_OWNER','ポート所有者が不明です',p.id);if(p.binding){endpoint(p.binding,p.direction,p.id);const a=ancestry(p.binding.nodeId);if(a.error||!a.a.slice(1).includes(p.nodeId))add('BINDING_DESCENDANT','bindingは厳密な子孫を指す必要があります',p.id)}}
 for(const e of map.edges.values()){endpoint(e.source,'out',e.id);endpoint(e.target,'in',e.id)}
 for(const k of ['nodes','edges'])for(const x of map[k].values()){if(g.role==='observed'&&!x.evidence)add('EVIDENCE_REQUIRED','観測グラフには根拠種別が必要です',x.id);if(g.role==='design'&&own(x,'designIds'))add('ROLE','designIdsは観測グラフ用です',x.id)}
 for(const k of ['links','constraints'])for(const x of map[k].values()){
  if(!map[x.target.kind==='node'?'nodes':'edges'].has(x.target.id))add('DANGLING_TARGET','対象が存在しません',x.id);
  if(k==='links'){if(!pathAllowed(x.path))add('UNSAFE_PATH','安全な相対パスが必要です',x.id);if(x.span&&x.span.startLine>x.span.endLine)add('SPAN','行範囲が逆です',x.id)}
  if(k==='constraints'&&x.rule&&(!ns.has(x.rule.sourceNodeId)||!ns.has(x.rule.targetNodeId)))add('DANGLING_RULE','制約の端点が存在しません',x.id)
 }return issues
}
export function assertGraph(g){const d=validate(g);if(d.length)throw new GraphError('グラフ構造エラー','STRUCTURE',422,d);return g}
export function rules(g){assertGraph(g);const actual=new Set(g.edges.map(e=>JSON.stringify([e.source.nodeId,e.target.nodeId,e.kind])));return (g.constraints||[]).map(c=>{if(!c.rule)return {id:c.id,state:'unverified',statement:c.statement};let r=c.rule;let present=actual.has(JSON.stringify([r.sourceNodeId,r.targetNodeId,r.edgeKind]));return {id:c.id,state:present===(r.type==='required-relation')?'pass':'fail',statement:c.statement}})}
export function diff(a,b){assertGraph(a);assertGraph(b);if(a.graphId!==b.graphId||a.role!==b.role)throw new GraphError('同じgraphIdとroleのグラフを比較してください','DIFFERENT_GRAPH',409);
 const result={};const ai=index(a),bi=index(b);for(const k of COLLECTIONS){const x=ai[k],y=bi[k],added=[],removed=[],changed=[];for(const [id,v] of y){if(!x.has(id))added.push(id);else if(!same(v,x.get(id))){const before=x.get(id);changed.push({id,fields:[...new Set([...Object.keys(before),...Object.keys(v)])].filter(k=>!same(before[k],v[k])),before,after:v})}}for(const id of x.keys())if(!y.has(id))removed.push(id);result[k]={added:added.sort(cmp),removed:removed.sort(cmp),changed:changed.sort((a,b)=>cmp(a.id,b.id))}}
 return {graphId:a.graphId,collections:result,titleChanged:a.title!==b.title,attrsChanged:!same(a.attrs,b.attrs)}
}
export function applyPatch(graph,actualHash,patch){assertGraph(graph);const d=schemaErrors(patch,PATCH_SCHEMA);if(d.length)throw new GraphError('変更案の形式が不正です','PATCH_SCHEMA',400,d.map(m=>diag('SCHEMA',m)));
 if(patch.baseSha256!==actualHash)throw new GraphError('取得後にグラフが変更されました。再取得して提案してください','CONFLICT',409);
 const next=clone(graph);const removedIds=new Set();
 for(const op of patch.operations){const arr=next[op.collection]||=([]);if(op.op==='add'){if(removedIds.has(op.value.id))throw new GraphError('削除IDの再利用は禁止です','ID_REUSE',422);arr.push(clone(op.value));continue}
  const i=arr.findIndex(v=>v.id===op.id);if(i<0)throw new GraphError('対象IDがありません: '+op.id,'UNKNOWN_ID',422);if(op.op==='remove'){removedIds.add(op.id);arr.splice(i,1)}else{if(op.value.id!==op.id)throw new GraphError('ID変更は禁止です','IMMUTABLE_ID',422);arr[i]=clone(op.value)}
 }
 return assertGraph(next)
}
export function projection(g,scope=null,kinds=null){
 assertGraph(g);const m=index(g),ns=m.nodes,ports=m.ports;if(scope!==null&&!ns.has(scope))throw new GraphError('scopeが存在しません','NOT_FOUND',404);
 const path=id=>{const p=[];while(id!=null){p.unshift(id);id=ns.get(id).parentId}return p},sp=scope===null?[]:path(scope);
 const nodes=new Map(),edges=new Map(),hidden=new Map();
 const nodeRecord=(id,role='local',actual=id)=>{if(!nodes.has(id)){const element=ns.get(actual);nodes.set(id,{id,nodeId:actual,label:role==='boundary'?element.label+'（境界）':element.label,kind:element.kind,role,childCount:g.nodes.filter(n=>n.parentId===actual).length,hiddenCount:0})}return id};
 for(const n of g.nodes)if((n.parentId??null)===scope)nodeRecord(n.id);
 function mapped(ep){let resolved=ep;while(resolved.portId&&ports.get(resolved.portId)?.binding)resolved=ports.get(resolved.portId).binding;const p=path(resolved.nodeId);let i=0;while(i<Math.min(sp.length,p.length)&&sp[i]===p[i])i++;if(!sp.length)return {id:p[0],inside:true,actual:p[0],role:'local'};if(i===sp.length)return p.length>i?{id:p[i],inside:true,actual:p[i],role:'local'}:{id:'boundary:'+scope,inside:true,actual:scope,role:'boundary'};const branch=p[i]??p.at(-1);return {id:'outside:'+branch,inside:false,actual:branch,role:'external'}}
 for(const e of g.edges){if(kinds&&!kinds.includes(e.kind))continue;const a=mapped(e.source),b=mapped(e.target);if(!a.inside&&!b.inside)continue;if(a.id===b.id&&!(e.source.nodeId===e.target.nodeId&&e.source.nodeId===a.id)){hidden.set(a.id,(hidden.get(a.id)||0)+1);continue}nodeRecord(a.id,a.role,a.actual);nodeRecord(b.id,b.role,b.actual);
  const k=JSON.stringify([a.id,b.id,e.kind]),projected=a.id!==e.source.nodeId||b.id!==e.target.nodeId||!!ports.get(e.source.portId)?.binding||!!ports.get(e.target.portId)?.binding;
  if(!edges.has(k))edges.set(k,{id:k,source:a.id,target:b.id,kind:e.kind,originalIds:[],projected:false,labels:[]});
  const v=edges.get(k);v.originalIds.push(e.id);v.projected||=projected;if(e.label||e.condition)v.labels.push(e.label||e.condition)
 }
 for(const [id,n] of nodes)n.hiddenCount=hidden.get(id)||0;
 return {scope,breadcrumbs:sp.map(id=>({id,label:ns.get(id).label})),nodes:[...nodes.values()].sort((a,b)=>cmp(a.id,b.id)),edges:[...edges.values()].map(e=>({...e,originalIds:e.originalIds.sort(cmp)})).sort((a,b)=>cmp(a.id,b.id)),hiddenCount:[...hidden.values()].reduce((a,b)=>a+b,0)}
}
export function neighbors(g,id,{direction='both',depth=2,kinds=null,limit=500}={}){
 assertGraph(g);if(!g.nodes.some(n=>n.id===id))throw new GraphError('頂点がありません','NOT_FOUND',404);if(!['in','out','both'].includes(direction)||!Number.isSafeInteger(depth)||depth<0||depth>20||!Number.isSafeInteger(limit)||limit<1||limit>1000)throw new GraphError('探索条件が不正です');
 const es=g.edges.filter(e=>!kinds||kinds.includes(e.kind)),seen=new Map([[id,0]]),queue=[id];let omitted=0;
 const adjacency=new Map(g.nodes.map(n=>[n.id,[]]));for(const e of es){if(direction!=='in')adjacency.get(e.source.nodeId).push(e.target.nodeId);if(direction!=='out')adjacency.get(e.target.nodeId).push(e.source.nodeId)}
 const omittedIds=new Set();for(let j=0;j<queue.length;j++){const from=queue[j],distance=seen.get(from);if(distance>=depth)continue;for(const to of adjacency.get(from)){if(seen.has(to))continue;if(seen.size>=limit){omittedIds.add(to);continue}seen.set(to,distance+1);queue.push(to)}}omitted=omittedIds.size;
 return {origin:id,direction,depth,omitted,limitReached:omitted>0,nodes:g.nodes.filter(n=>seen.has(n.id)).map(n=>({...n,distance:seen.get(n.id)})),edges:es.filter(e=>seen.has(e.source.nodeId)&&seen.has(e.target.nodeId))}
}
export function getElement(g,id,kind='node'){const m=index(g),x=m[kind==='edge'?'edges':'nodes'].get(id);if(!x)throw new GraphError('指定要素がありません','NOT_FOUND',404);return {element:x,kind,links:(g.links||[]).filter(l=>l.target.id===id&&l.target.kind===kind),constraints:(g.constraints||[]).filter(c=>c.target.id===id&&c.target.kind===kind),children:kind==='node'?g.nodes.filter(n=>n.parentId===id):[],relations:kind==='node'?g.edges.filter(e=>e.source.nodeId===id||e.target.nodeId===id):[]}}
