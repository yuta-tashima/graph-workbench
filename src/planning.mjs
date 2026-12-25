import {canonical,clone,GraphError,rules,obj,pathAllowed} from './core.mjs';
import {sha} from './store.mjs';import {scopeSpecification,impactBetween} from './planning-core.mjs';
import {previewAnalysis,loadObserved,compareImplementation} from './observation.mjs';
const fail=(m,c='PLANNING_INPUT',s=400)=>{throw new GraphError(m,c,s)};
const digest=x=>sha(canonical(x));
const semanticHash=g=>{const copy=clone(g);for(const l of copy.links||[])if(['source','test'].includes(l.role)){delete l.sha256;if(l.symbol)delete l.span}return digest(copy)};
const DESIGN_GUIDE=[
 '対象範囲と境界の関係・ポート・制約を先に確認する。記載されていない業務意味や要件を勝手に追加しない。',
 '対象頂点のソース参照を確認し、未接続のものは実際のコードに対応づける。候補ファイルは許可リストではない。',
 '設計の意味を変える必要があれば実装を中断し、設計変更案と影響範囲を提示して承認を求める。',
 '実装後にソース/テスト参照のシンボル・行範囲・SHA-256を再確認する。同じ意味の参照更新のみ許容する。',
 'テストは利用者が許可した既存コマンドで別途実行し、実行結果と未検証事項を報告する。このツール自体は実行しない。',
 'check-taskで静的比較を再実行し、未確定・追加関係・禁止関係候補を人間に報告する。静的検出は実行時の正しさを証明しない。'
];
function linkInfo(store,l){try{const s=store.inspectLink(l,'worktree',false);return {id:l.id,path:l.path,role:l.role,target:l.target,status:s.status,actualSha256:s.actualSha256??null}}catch{return {id:l.id,path:l.path,role:l.role,target:l.target,status:'blocked',actualSha256:null}}}
function gitBaseline(store){try{const commit=store.commit('HEAD'),p=store.changedPaths(commit);return {commit,changedPaths:p.paths,excludedCount:p.excludedCount}}catch{return null}}
export function createTask(store,{nodeIds,goal='',paths=['src']}={}){
 if(typeof goal!=='string'||goal.length>4000||!Array.isArray(paths)||!paths.length||paths.length>30||paths.some(p=>!pathAllowed(p)))fail('目標または解析パスが不正です');
 const s=store.load();if(s.graph.role!=='design')fail('設計グラフを指定してください','GRAPH_ROLE',400);
 const specification=scopeSpecification(s.graph,nodeIds),scope=new Set(specification.scopeIds),edgeSet=new Set(specification.edges.filter(e=>scope.has(e.source.nodeId)||scope.has(e.target.nodeId)).map(e=>e.id));
 const links=specification.links.map(l=>linkInfo(store,l)),candidateFiles={target:[...new Set(links.filter(l=>l.target.kind==='node'?scope.has(l.target.id):edgeSet.has(l.target.id)).map(l=>l.path))].sort(),boundary:[...new Set(links.map(l=>l.path))].sort()};
 candidateFiles.boundary=candidateFiles.boundary.filter(p=>!candidateFiles.target.includes(p));
 const contract={taskVersion:'0.1',graphId:s.graph.graphId,designFile:s.file,designBaseSha256:s.baseSha256,designIntentSha256:semanticHash(s.graph),goal,analysisPaths:paths,specification,sourceBaseline:links,candidateFiles,gitBaseline:gitBaseline(store),instructions:DESIGN_GUIDE,acceptance:{staticDirectCalls:specification.edges.filter(e=>e.kind==='call').map(e=>e.id),graphConstraints:specification.constraints.map(c=>c.id),manualRelations:specification.edges.filter(e=>e.kind!=='call').map(e=>e.id),testLinks:specification.links.filter(l=>l.role==='test').map(l=>l.id),testsMustBeReported:true}};
 if(store.load().baseSha256!==s.baseSha256)fail('タスク生成中に設計が変わりました','CONFLICT',409);
 if(Buffer.byteLength(JSON.stringify(contract))>1024*1024)fail('実装指示が大きすぎます。範囲を分割してください','SIZE_LIMIT',413);
 return {...contract,taskSha256:digest(contract)}
}
export function checkTask(store,task){
 if(!obj(task)||task.taskVersion!=='0.1'||typeof task.taskSha256!=='string'||!Array.isArray(task.specification?.targetIds)||!Array.isArray(task.analysisPaths)||!Array.isArray(task.sourceBaseline)||task.sourceBaseline.some(l=>!obj(l)||typeof l.id!=='string'))fail('実装指示JSONが必要です');
 const {taskSha256,...contract}=task;if(digest(contract)!==taskSha256)fail('実装指示の内容が変化しています','TASK_HASH',409);
 const s=store.load();if(s.graph.role!=='design'||task.graphId!==s.graph.graphId||task.designFile!==s.file)fail('別の設計に対する実装指示です','TASK_GRAPH',409);
 if(semanticHash(s.graph)!==task.designIntentSha256)return {taskSha256,designBaseSha256:s.baseSha256,status:'blocked',designStatus:'intent-changed',blockers:[{type:'DESIGN_CHANGED',message:'設計の意味が変わりました。変更をレビューして新しい指示を生成してください。'}],review:[],limitations:['自己ハッシュは内容の整合性確認であり、承認や署名ではない。']};
 if(!Array.isArray(task.analysisPaths)||!task.analysisPaths.length||task.analysisPaths.length>30||task.analysisPaths.some(p=>!pathAllowed(p)))fail('解析対象が不正です');
 const spec=scopeSpecification(s.graph,task.specification.targetIds),blockers=[],review=[],sourceChanges=[];
 const baseline=new Map(task.sourceBaseline.map(l=>[l.id,l]));
 const currentLinks=spec.links.map(l=>linkInfo(store,l));
 for(const l of currentLinks){const b=baseline.get(l.id);if(b&&b.actualSha256!==l.actualSha256)sourceChanges.push({linkId:l.id,path:l.path,before:b.actualSha256,after:l.actualSha256});if(l.status!=='matched'){const issue={type:'LINK_UNVERIFIED',id:l.id,path:l.path,status:l.status};if(['source','test'].includes(l.role))blockers.push(issue);else review.push(issue)}}
 for(const id of spec.scopeIds){const n=spec.nodes.find(x=>x.id===id);if(n.detailState==='draft')review.push({type:'DRAFT',id,message:'設計詳細が未確定'});if(n.kind==='function'&&!spec.links.some(l=>l.role==='source'&&l.target.id===id&&l.target.kind==='node'))review.push({type:'UNLINKED_FUNCTION',id,message:'関数の対応リンクが必要'})}
 const required=new Set(spec.constraints.map(c=>c.id));const designRules=rules(s.graph).filter(r=>required.has(r.id));for(const r of designRules)if(r.state==='fail')blockers.push({type:'DESIGN_RULE_FAILED',id:r.id,statement:r.statement});
 let actual=null,observationMode='fresh-preview';
 try{actual=previewAnalysis(store,{paths:task.analysisPaths}).report}
 catch(e){if(!(e instanceof GraphError))throw e;observationMode='unavailable';review.push({type:'FRESH_ANALYSIS_UNAVAILABLE',code:e.code,message:e.message});try{actual=compareImplementation(store);observationMode='saved-only'}catch{}}
 const edgeIds=new Set(spec.edges.map(e=>e.id)),nodeIds=new Set(spec.nodes.map(n=>n.id));
 const comparison=actual?{mapping:actual.mapping.filter(x=>nodeIds.has(x.designId)),edges:actual.edges.filter(e=>edgeIds.has(e.designId)),constraints:actual.constraints.filter(c=>required.has(c.id)),freshness:actual.freshness,analysis:actual.analysis,additional:actual.additional.filter(e=>{const mapped=new Set(actual.mapping.filter(m=>spec.scopeIds.includes(m.designId)).flatMap(m=>m.observedIds));return mapped.has(e.source)||mapped.has(e.target)})}:null;
 if(comparison){
  if(observationMode==='fresh-preview'){
   for(const e of comparison.edges)if(e.kind==='call'&&e.status!=='observed')blockers.push({type:'CALL_NOT_CONFIRMED',id:e.designId,status:e.status});
   for(const c of comparison.constraints)if(c.status==='potential-violation')blockers.push({type:'FORBIDDEN_CALL_CANDIDATE',id:c.id});else if(['not-observed','dispatch-candidate'].includes(c.status))blockers.push({type:'REQUIRED_CALL_NOT_CONFIRMED',id:c.id});
   for(const f of comparison.freshness)if(f.status!=='matched')blockers.push({type:'OBSERVATION_STALE',path:f.path,status:f.status});
  }
  for(const c of comparison.constraints)if(!['observed','potential-violation','not-observed'].includes(c.status))review.push({type:'MANUAL_CONSTRAINT',id:c.id,statement:c.statement});
  for(const e of comparison.additional)review.push({type:'ADDITIONAL_CALL',id:e.id});
  for(const d of comparison.analysis.diagnostics||[])review.push({type:'ANALYSIS_DIAGNOSTIC',path:d.path,code:d.code});
  if(comparison.analysis.unresolvedCalls)review.push({type:'UNRESOLVED_CALLS',count:comparison.analysis.unresolvedCalls,message:'解析対象全体の未解決件数'});
 }
 for(const e of spec.edges.filter(e=>e.kind!=='call'||e.condition))review.push({type:'MANUAL_RELATION',id:e.id,kind:e.kind,condition:e.condition??null});
 if(observationMode!=='fresh-preview'&&spec.edges.some(e=>e.kind==='call'))blockers.push({type:'FRESH_ANALYSIS_REQUIRED'});
 review.push({type:'TEST_EXECUTION_NOT_VERIFIED',links:spec.links.filter(l=>l.role==='test').map(l=>l.id),message:'テスト実行結果と回帰確認は別途提示が必要'});
 let git=null;
 if(task.gitBaseline?.commit){try{const current=store.changedPaths(task.gitBaseline.commit),baselinePaths=new Set(task.gitBaseline.changedPaths||[]),planned=new Set(spec.links.map(l=>l.path));git={...current,preexistingPaths:current.paths.filter(p=>baselinePaths.has(p)),outsideLinkedPaths:current.paths.filter(p=>!planned.has(p)&&p!==store.file&&p!==(store.file.includes('/')?store.file.slice(0,store.file.lastIndexOf('/')+1):'')+'observed.graph.json')};if(git.outsideLinkedPaths.length)review.push({type:'OUTSIDE_LINKED_PATHS',paths:git.outsideLinkedPaths,message:'タスク外とは断定できない。差分を確認する。'})}catch{review.push({type:'GIT_UNAVAILABLE'})}}
 if(store.load().baseSha256!==s.baseSha256)fail('検証中に設計が変わりました','CONFLICT',409);
 return {taskSha256,designBaseSha256:s.baseSha256,designStatus:s.baseSha256===task.designBaseSha256?'unchanged':'anchor-or-format-changed',status:blockers.length?'blocked':'review-required',observationMode,blockers,review,sourceChanges,currentLinks,git,comparison,limitations:['自己ハッシュは承認・署名ではない。信頼できる場所に保存した元の指示と照合すること。','機械確認が通っても最終合格とはしない。テスト実行・実行順序・条件・設計の意味の承認は別途必要。','Git差分は指定コミットとの比較であり、タスクだけの変更とは断定できない。']}
}
export function impactCurrent(store,{nodeIds=[],paths=[],depth=3}={}){const s=store.load();if(!Array.isArray(nodeIds)||!Array.isArray(paths)||!nodeIds.length&&!paths.length)fail('頂点または変更ファイルを指定してください');return {...impactBetween(s.graph,s.graph,{nodeIds,paths,depth}),before:{ref:s.ref,baseSha256:s.baseSha256},after:{ref:s.ref,baseSha256:s.baseSha256}}}
export function impactGit(store,{from='HEAD',to='worktree',depth=3}={}){
 if(from==='worktree')fail('比較元はGitコミットを指定してください');const before=store.load(from),after=store.load(to),p=store.changedPaths(before.ref,after.ref);
 if(after.ref==='worktree'&&store.load().baseSha256!==after.baseSha256)fail('比較中に設計が変化しました','CONFLICT',409);
 return {...impactBetween(before.graph,after.graph,{paths:p.paths.filter(x=>x!==store.file),depth}),before:{ref:before.ref,baseSha256:before.baseSha256},after:{ref:after.ref,baseSha256:after.baseSha256},git:p}
}
export function impactPatch(store,patch,{depth=3}={}){
 const before=store.load(),p=store.preview(patch);if(before.baseSha256!==p.baseSha256)fail('設計の版が変化しました','CONFLICT',409);
 return {...impactBetween(before.graph,p.graph,{depth}),before:{ref:'worktree',baseSha256:before.baseSha256},after:{ref:'proposal',baseSha256:p.nextSha256},ruleResults:p.rules}
}
