// Local provenance bridge for CKO bundles. References only; never copies query text,
// excerpts, conversation bodies, archive paths, anchors or private configuration.
import {GraphError,assertGraph} from './core.mjs';
const fail=m=>{throw new GraphError(m,'CKO_REFERENCE_INPUT',400)};
const safeId=v=>typeof v==='string'&&v.length>0&&v.length<=512&&!/[\x00-\x1f\x7f]/.test(v);
export function selectCkoReferences(snapshot,bundle,nodeId,citationIds){
 assertGraph(snapshot.graph);
 if(snapshot.graph.role!=='design'||!snapshot.graph.nodes.some(n=>n.id===nodeId))fail('対象の設計頂点を指定してください');
 if(!Array.isArray(citationIds)||!citationIds.length||citationIds.length>30||citationIds.some(x=>!safeId(x))||new Set(citationIds).size!==citationIds.length)fail('引用IDを1〜30件、重複なしで明示してください');
 if(!bundle||!Array.isArray(bundle.results)||!Array.isArray(bundle.citations)||bundle.results.length>1000||bundle.citations.length>5000)fail('CKOのJSON bundle（results と citations）が必要です');
 if(!/^[0-9a-f]{64}$/.test(snapshot.baseSha256||''))fail('現在の設計ハッシュが必要です');
 const known=new Map();
 for(const c of bundle.citations){
  if(!c||!safeId(c.citation_id)||known.has(c.citation_id))fail('CKO引用IDが不正または重複しています');
  known.set(c.citation_id,c);
 }
 const byCitation=new Map(citationIds.map(id=>[id,new Set()]));
 for(const row of bundle.results){
  if(!row||!safeId(row.result_id)||!Array.isArray(row.citation_ids??[])||(row.citation_ids??[]).some(id=>!safeId(id)))fail('CKO検索結果の参照形式が不正です');
  for(const id of row.citation_ids??[])if(byCitation.has(id))byCitation.get(id).add(row.result_id);
 }
 const references=citationIds.map(id=>{
  if(!known.has(id)||!byCitation.get(id).size)fail('検索結果に存在しない引用IDです');
  return {citationId:id,resultIds:[...byCitation.get(id)].sort()}
 });
 // No query/result text, archive_locator or anchor fields in the returned object.
 // The sidecar is private metadata and is not part of the graph or public export.
 return {schemaVersion:'0.1',source:'cko',visibility:'private',graphId:snapshot.graph.graphId,designBaseSha256:snapshot.baseSha256,nodeId,references};
}
