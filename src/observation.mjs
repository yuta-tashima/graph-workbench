import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {ProjectStore,sha} from './store.mjs';import {GraphError,canonical,assertGraph} from './core.mjs';import {analyzeCode} from './analyze.mjs';
const fail=(m,c='CONFLICT',s=409)=>{throw new GraphError(m,c,s)};
export function observedStore(store){
 const file=path.posix.join(path.posix.dirname(store.file),'observed.graph.json');
 if(file===store.file)fail('設計ファイルと観測ファイルを分離してください','GRAPH_PATH',400);
 const result=new ProjectStore({root:store.root,file,allowWrite:store.allowWrite});
 const actual=result.resolved(file,{missing:true});
 if(actual!==path.join(path.dirname(store.resolved(store.file)),path.basename(actual))||actual===store.resolved(store.file)||fs.existsSync(actual)&&fs.lstatSync(path.join(store.root,...file.split('/'))).isSymbolicLink())fail('観測ファイルの保存先が安全ではありません','UNSAFE_PATH',403);
 return result
}
function existing(store){
 const s=observedStore(store);if(!fs.existsSync(s.resolved(s.file,{missing:true})))return null;
 const r=s.load();if(r.graph.role!=='observed'||r.graph.graphId!=='observed-'+sha(store.file).slice(0,16))fail('既存ファイルはこの設計の観測グラフではありません','GRAPH_ROLE',409);
 return r
}
export function loadObserved(store){const r=existing(store);if(!r)fail('観測グラフがありません。解析を実行してください','NOT_FOUND',404);return r}
export function compareImplementation(store,design=store.load(),observed=loadObserved(store)){
 const d=design.graph,o=observed.graph;if(d.role!=='design'||o.role!=='observed')fail('設計・観測の区別が必要です','GRAPH_ROLE',400);
 const a=o.attrs?.analysis||{},freshness=(a.files||[]).map(f=>({path:f.path,status:store.linkStatus({path:f.path,sha256:f.sha256})}));
 const fresh=new Map(freshness.map(f=>[f.path,f.status]));const obsLinks=(o.links||[]).filter(l=>l.role==='source'&&l.target.kind==='node');
 const maps=new Map(),mapping=[];
 for(const n of d.nodes){
  const links=(d.links||[]).filter(l=>l.role==='source'&&l.target.kind==='node'&&l.target.id===n.id),matches=new Set(),details=[];
  for(const l of links){
   const candidates=obsLinks.filter(x=>x.path===l.path&&x.symbol===l.symbol&&x.sha256===l.sha256&&(!l.span||x.span?.startLine===l.span.startLine&&x.span?.endLine===l.span.endLine));
   let status;if(!l.sha256||!l.symbol)status='unverified';else if(store.linkStatus(l)!=='matched'||fresh.has(l.path)&&fresh.get(l.path)!=='matched')status='stale';else if(candidates.length===1){status='mapped';matches.add(candidates[0].target.id)}else status=candidates.length?'ambiguous':'not-mapped';
   details.push({linkId:l.id,status,candidates:candidates.map(c=>c.target.id)})
  }
  const status=!links.length?'unlinked':details.every(x=>x.status==='mapped')?'mapped':details.some(x=>x.status==='stale')?'stale':'unconfirmed';
  if(status==='mapped')maps.set(n.id,[...matches]);mapping.push({designId:n.id,label:n.label,status,observedIds:[...matches],details})
 }
 const match=(s,t,kind='call')=>{const src=maps.get(s),dst=maps.get(t);if(!src||!dst)return null;return o.edges.filter(e=>e.kind===kind&&src.includes(e.source.nodeId)&&dst.includes(e.target.nodeId)).map(e=>e.id)};
 const edges=d.edges.map(e=>{const hits=e.kind==='call'?match(e.source.nodeId,e.target.nodeId):null;const candidates=e.kind==='call'?match(e.source.nodeId,e.target.nodeId,'dispatch-call')||[]:[];return {designId:e.id,label:e.label||e.id,kind:e.kind,source:e.source.nodeId,target:e.target.nodeId,status:e.kind!=='call'?'not-checked':hits?.length?'observed':candidates.length?'dispatch-candidate':hits?'not-observed':'unconfirmed',observedIds:hits||[],...(candidates.length?{dispatchCandidateIds:candidates}:{})}});
 const constraints=(d.constraints||[]).map(c=>{const r=c.rule,hits=r?.edgeKind==='call'?match(r.sourceNodeId,r.targetNodeId):null;const candidates=r?.edgeKind==='call'?match(r.sourceNodeId,r.targetNodeId,'dispatch-call')||[]:[];let status='not-checked';if(r?.edgeKind==='call')status=hits===null?'unconfirmed':r.type==='required-relation'?(hits.length?'observed':candidates.length?'dispatch-candidate':'not-observed'):r.type==='forbidden-relation'&&(hits.length||candidates.length)?'potential-violation':'unconfirmed';return {id:c.id,statement:c.statement,status,observedIds:hits||[],...(candidates.length?{dispatchCandidateIds:candidates}:{})}});
 const covered=new Set(edges.flatMap(e=>e.observedIds)),mappedNodes=new Set([...maps.values()].flat());const additional=o.edges.filter(e=>e.kind==='call'&&!covered.has(e.id)&&mappedNodes.has(e.source.nodeId)&&mappedNodes.has(e.target.nodeId)).map(e=>({id:e.id,source:e.source.nodeId,target:e.target.nodeId,label:e.label,status:'additional-observed'}));
 return {designBaseSha256:design.baseSha256,observedBaseSha256:observed.baseSha256,freshness,mapping,edges,constraints,additional,analysis:a,limitations:['確認対象は直接呼び出しの存在のみ。順序・条件・到達可能性・実行時動作は保証しない。','not-observed は静的解析で未検出という意味であり、不存在の証明ではない。','設計の未接続頂点や未解決呼び出しは自動で対応づけない。']}
}
export function previewAnalysis(store,request={}){
 const design=store.load();if(design.graph.role!=='design')fail('指定した正本が設計グラフではありません','GRAPH_ROLE',400);
 const old=existing(store),graph=analyzeCode(store,request.paths||['src']);if(!graph.attrs.analysis.parsedFiles)fail('解析できるファイルがありません。対象パスと構文を確認してください','ANALYSIS_EMPTY',422);
 const bytes=canonical(graph);if(Buffer.byteLength(bytes)>4*1024*1024)fail('観測グラフサイズ上限','SIZE_LIMIT',413);
 const observed={graph,baseSha256:sha(bytes),file:observedStore(store).file,ref:'worktree'};
 return {designBaseSha256:design.baseSha256,observedBaseSha256:old?.baseSha256??null,proposedSha256:observed.baseSha256,observed,report:compareImplementation(store,design,observed)}
}
export function applyAnalysis(store,request={}){
 if(!store.allowWrite)fail('書込み権限が必要','FORBIDDEN',403);
 if(typeof request.expectedDesign!=='string'||!Object.hasOwn(request,'expectedObserved')||typeof request.expectedPreview!=='string')fail('previewの設計・観測・提案ハッシュが必要','EXPECTED_HASH',400);
 const os=observedStore(store),target=os.resolved(os.file,{missing:true}),lock=target+'.gw-lock';let fd,tmp;
 try{
  try{fd=fs.openSync(lock,'wx',0o600)}catch(e){if(e.code==='EEXIST')fail('観測グラフ更新中');throw e}
  const p=previewAnalysis(store,request);
  if(p.designBaseSha256!==request.expectedDesign||p.observedBaseSha256!==request.expectedObserved||p.proposedSha256!==request.expectedPreview)fail('設計・観測・解析対象のいずれかがpreview後に変化しました');
  if(p.report.freshness.some(f=>f.status!=='matched'))fail('解析中にソースが変化しました');
  tmp=target+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';fs.writeFileSync(tmp,canonical(p.observed.graph),{flag:'wx',mode:0o600});
  if(store.load().baseSha256!==p.designBaseSha256||(existing(store)?.baseSha256??null)!==p.observedBaseSha256||os.resolved(os.file,{missing:true})!==target)fail('保存直前に状態が変化しました');
  fs.renameSync(tmp,target);tmp=null;return {observed:loadObserved(store),report:p.report}
 }finally{if(tmp)try{fs.unlinkSync(tmp)}catch{}if(fd!==undefined){fs.closeSync(fd);try{fs.unlinkSync(lock)}catch{}}}
}
