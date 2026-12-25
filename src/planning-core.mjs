import {assertGraph,diff,index,GraphError,pathAllowed} from './core.mjs';
const uniq=a=>[...new Set(a)].sort();
const MAX_SCOPE=200,MAX_IMPACT=500;
function fail(m,c='PLANNING_INPUT',s=400){throw new GraphError(m,c,s)}
// Port bindings are followed, but retain original endpoint and edge identity.
function endpoints(e,m){const resolve=p=>{let x=p;while(x.portId&&m.ports.get(x.portId)?.binding)x=m.ports.get(x.portId).binding;return x.nodeId};return [e.source.nodeId,e.target.nodeId,resolve(e.source),resolve(e.target)]}
function targetNodes(x,m){if(x.kind==='node')return [x.id];const e=m.edges.get(x.id);return e?endpoints(e,m):[]}
function relatedNodes(k,x,m){
 if(k==='nodes')return [x.id];
 if(k==='edges')return endpoints(x,m);
 if(k==='ports')return [x.nodeId,...(x.binding?[x.binding.nodeId]:[])];
 if(k==='links')return targetNodes(x.target,m);
 if(k==='constraints')return [...targetNodes(x.target,m),...(x.rule?[x.rule.sourceNodeId,x.rule.targetNodeId]:[])];
 return []
}
function selectedScope(g,ids){
 const set=new Set(ids),children=new Map();for(const n of g.nodes){if(!children.has(n.parentId))children.set(n.parentId,[]);children.get(n.parentId).push(n.id)}
 const queue=[...set];for(let i=0;i<queue.length;i++){if(queue.length>MAX_SCOPE)fail('選択範囲が大きすぎます。小さい内部グラフを選んでください','SCOPE_LIMIT',413);for(const ch of children.get(queue[i])||[])if(!set.has(ch)){set.add(ch);queue.push(ch)}}return set
}
export function scopeSpecification(g,ids){
 assertGraph(g);if(!Array.isArray(ids)||!ids.length||ids.length>30||ids.some(x=>typeof x!=='string'))fail('対象頂点を1〜30個指定してください');
 const m=index(g);for(const id of ids)if(!m.nodes.has(id))fail('対象頂点がありません: '+id,'NOT_FOUND',404);
 const scope=selectedScope(g,ids),edges=g.edges.filter(e=>endpoints(e,m).some(n=>scope.has(n))),edgeIds=new Set(edges.map(e=>e.id));
 // Include related context, ancestors and interface/port definitions, not arbitrary whole graph.
 const direct=new Set([...scope,...edges.flatMap(e=>endpoints(e,m))]);
 const relevant=x=>x.kind==='node'?direct.has(x.id):edgeIds.has(x.id);
 const scopeAncestors=new Set(scope);for(const id of scope){let n=m.nodes.get(id);while(n?.parentId!=null){scopeAncestors.add(n.parentId);n=m.nodes.get(n.parentId)}}
 const constraints=(g.constraints||[]).filter(c=>relevant(c.target)||c.target.kind==='node'&&scopeAncestors.has(c.target.id)||c.rule&&[c.rule.sourceNodeId,c.rule.targetNodeId].some(n=>scope.has(n)));
 for(const c of constraints){for(const id of relatedNodes('constraints',c,m))direct.add(id)}
 const ancestors=new Set(direct);for(const id of direct){let p=m.nodes.get(id)?.parentId;while(p!=null){ancestors.add(p);p=m.nodes.get(p)?.parentId}}
 const ports=(g.ports||[]).filter(p=>direct.has(p.nodeId)||p.binding&&direct.has(p.binding.nodeId)||edges.some(e=>[e.source.portId,e.target.portId].includes(p.id)));
 for(const p of ports){ancestors.add(p.nodeId);if(p.binding)ancestors.add(p.binding.nodeId)}
 const links=(g.links||[]).filter(l=>relevant(l.target)||l.target.kind==='node'&&scopeAncestors.has(l.target.id)); 
 if(ancestors.size>MAX_IMPACT||edges.length>2000||links.length>2000||constraints.length>1000||ports.length>1000)fail('仕様コンテキスト上限。対象を分割してください','SCOPE_LIMIT',413);
 return {targetIds:uniq(ids),scopeIds:uniq([...scope]),nodes:g.nodes.filter(n=>ancestors.has(n.id)).map(n=>({...n,scopeRole:scope.has(n.id)?'target':direct.has(n.id)?'boundary':'ancestor'})),edges,ports,links,constraints};
}
export function impactBetween(before,after,{nodeIds=[],paths=[],depth=3}={}){
 assertGraph(before);assertGraph(after);if(before.graphId!==after.graphId||before.role!==after.role||before.role!=='design')fail('同一設計の版を比較してください','DIFFERENT_GRAPH',409);
 if(!Array.isArray(nodeIds)||nodeIds.length>30||nodeIds.some(id=>typeof id!=='string')||!Array.isArray(paths)||paths.length>2000||paths.some(p=>!pathAllowed(p))||!Number.isSafeInteger(depth)||depth<0||depth>10)fail('影響探索パラメータが不正です');
 const old=index(before),now=index(after),delta=diff(before,after),states=[{g:before,m:old,revision:'before'},{g:after,m:now,revision:'after'}],results=new Map(),changedPaths=new Set(paths),linkedPaths=new Set(),matchedPaths=new Set();let truncated=false;
 for(const id of nodeIds)if(!old.nodes.has(id)&&!now.nodes.has(id))fail('対象頂点がありません: '+id,'NOT_FOUND',404);
 const deltaIds={};for(const [k,d] of Object.entries(delta.collections))deltaIds[k]=uniq([...d.added,...d.removed,...d.changed.map(x=>x.id)]);
 for(const s of states){
  const {g,m,revision}=s,seeds=new Map(),local=new Map(),adjs={upstream:new Map(),downstream:new Map()};
  function seed(id,r){if(!m.nodes.has(id))return;if(!seeds.has(id)){if(seeds.size>=MAX_IMPACT){truncated=true;return}seeds.set(id,[])}const list=seeds.get(id);if(list.length<20)list.push(r);else truncated=true}
  for(const id of selectedScope(g,nodeIds.filter(id=>m.nodes.has(id))))seed(id,{type:'selected'});
  for(const [k,ids] of Object.entries(deltaIds))for(const id of ids){const x=m[k].get(id);if(x)for(const n of relatedNodes(k,x,m))seed(n,{type:'graph-change',collection:k,id})}
  for(const l of g.links||[])if(changedPaths.has(l.path)){matchedPaths.add(l.path);for(const n of targetNodes(l.target,m))seed(n,{type:'source-change',path:l.path,linkId:l.id})}
  function addAdj(which,a,b,e){if(!adjs[which].has(a))adjs[which].set(a,[]);adjs[which].get(a).push([b,e.id,e.kind])}
  for(const e of g.edges){const [a,b,ra,rb]=endpoints(e,m);for(const [src,dst] of [[a,b],[ra,rb]]){if(['call','dependency','dispatch-call','construct'].includes(e.kind))addAdj('upstream',dst,src,e);addAdj('downstream',src,dst,e)}}
  for(const [id,reasons] of seeds)local.set(id,{roles:new Set(['direct']),reasons:reasons.map(r=>({...r,revision})),distance:0});
  for(const direction of ['upstream','downstream']){
   const seen=new Set(seeds.keys()),queue=[...seeds.keys()].map(id=>({id,distance:0}));
   for(let i=0;i<queue.length;i++){
    const {id,distance}=queue[i];if(distance>=depth)continue;
    for(const [next,edgeId,kind] of adjs[direction].get(id)||[]){
     if(seen.has(next))continue;if(local.size>=MAX_IMPACT&&!local.has(next)){truncated=true;continue}
     seen.add(next);queue.push({id:next,distance:distance+1});
     if(!local.has(next))local.set(next,{roles:new Set(),reasons:[],distance:distance+1});
     const rec=local.get(next);rec.roles.add(direction);rec.distance=Math.min(rec.distance,distance+1);rec.reasons.push({type:direction,via:id,edgeId,kind,revision});
    }
   }
  }
  for(const id of [...local.keys()]){let n=m.nodes.get(id);while(n?.parentId!=null){const p=n.parentId;if(!local.has(p)){if(local.size>=MAX_IMPACT){truncated=true;break}local.set(p,{roles:new Set(['ancestor']),reasons:[{type:'ancestor',via:id,revision}],distance:null})}n=m.nodes.get(p)}}
  for(const [id,r] of local){const n=m.nodes.get(id);if(!results.has(id))results.set(id,{id,label:n.label,kind:n.kind,parentId:n.parentId??null,roles:new Set(),reasons:[],distance:null,presence:[]});const o=results.get(id);o.label=n.label;o.kind=n.kind;o.parentId=n.parentId??null;for(const role of r.roles)o.roles.add(role);o.reasons.push(...r.reasons);o.presence.push(revision);if(r.distance!=null)o.distance=o.distance===null?r.distance:Math.min(o.distance,r.distance)}
  for(const l of g.links||[])if(targetNodes(l.target,m).some(n=>local.has(n)&&[...local.get(n).roles].some(r=>r!=='ancestor')))linkedPaths.add(l.path);
 }
 const nodes=[...results.values()].map(n=>({...n,roles:[...n.roles],presence:[...(old.nodes.has(n.id)?['before']:[]),...(now.nodes.has(n.id)?['after']:[])]})).sort((a,b)=>(a.distance??999)-(b.distance??999)||a.id.localeCompare(b.id));
 const included=new Set(nodes.map(n=>n.id)),edges=new Map();for(const s of states)for(const e of s.g.edges)if(included.has(e.source.nodeId)&&included.has(e.target.nodeId)){const key=JSON.stringify([e.id,e.source,e.target,e.kind]);if(!edges.has(key))edges.set(key,{...e,versions:[]});edges.get(key).versions.push(s.revision)}
 return {graphId:after.graphId,depth,nodes,edges:[...edges.values()].slice(0,2000),truncated:truncated||edges.size>2000,globalChanges:{titleChanged:delta.titleChanged,attrsChanged:delta.attrsChanged},changes:Object.fromEntries(Object.entries(delta.collections).map(([k,d])=>[k,{added:d.added,removed:d.removed,changed:d.changed.map(x=>x.id)}])),changedPaths:uniq(paths),unmappedChangedPaths:uniq(paths.filter(p=>!matchedPaths.has(p))),candidateFiles:uniq([...linkedPaths]),limitations:['影響候補であり、変更が必要とは断定しない。上流は call/dependency/dispatch-call/construct の逆方向、下流は有向辺の順方向。','探索の深さ・上限があり、未登録の関係や実行時の依存は検出できない。']}
}
