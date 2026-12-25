import {createTask,checkTask,impactCurrent,impactGit,impactPatch} from './planning.mjs';
import {previewAnalysis,applyAnalysis,loadObserved,observedStore,compareImplementation} from './observation.mjs';
import readline from 'node:readline';import {ProjectStore,config} from './store.mjs';import {schemaErrors,GraphError} from './core.mjs';import {PATCH_SCHEMA} from './schemas.mjs';
const modern='2026-07-28',legacy='2025-11-25',versions=[modern,legacy],serverInfo={name:'graph-workbench',version:'0.6.0-rc.4'},metaKey='io.modelcontextprotocol/protocolVersion';
const shape=(properties={},required=[])=>({type:'object',properties,required,additionalProperties:false});
const id={type:'string',pattern:'^[a-z][a-z0-9._-]{0,95}$'},ref={type:'string'},kind={enum:['node','edge']},str={type:'string'};
function buildTools(store){
 const tool=(name,description,inputSchema,call,readOnly=true)=>({name,description,inputSchema,call,annotations:{readOnlyHint:readOnly,destructiveHint:!readOnly,idempotentHint:readOnly,openWorldHint:false}});
 const paths={type:'array',items:str,maxItems:30,minItems:1};const hash={type:'string',pattern:'^[a-f0-9]{64}$'};
 const nodeIds={type:'array',items:id,minItems:1};const depth={type:'integer',minimum:0,maximum:10};
 const tools=[
 tool('graph_task_create','選択頂点・境界・制約から実装指示JSONを生成。コードや設計を書き換えない。',shape({nodeIds,goal:str,paths},['nodeIds']),a=>createTask(store,a)),
 tool('graph_task_check','保存済み実装指示で現在の設計と静的コード観測を確認。テスト実行・書き込みなし。',shape({task:{type:'object'}},['task']),a=>checkTask(store,a.task)),
 tool('graph_impact','選択頂点/変更ファイルから影響候補を計算。',shape({nodeIds,paths:{type:'array',items:str},depth}),a=>impactCurrent(store,a)),
 tool('graph_impact_git','Gitコミットからの設計・ファイル差分を用いて変更前後の影響候補を計算。',shape({from:ref,to:ref,depth}),a=>impactGit(store,a)),
 tool('graph_impact_patch','設計変更案の影響候補。適用しない。',PATCH_SCHEMA,a=>impactPatch(store,a)),
 tool('graph_analyze_preview','JS/TS/Javaを実行せず観測グラフを生成。書き込まない。',shape({paths}),a=>previewAnalysis(store,a)),
 tool('graph_observed','別ファイルの観測グラフを取得。',shape(),()=>loadObserved(store)),
 tool('graph_implementation_compare','設計と観測済みの直接呼出しを比較。',shape(),()=>compareImplementation(store)),
 tool('graph_observed_source','観測リンクのソース抜粋。',shape({id},['id']),a=>{loadObserved(store);return observedStore(store).content(a.id)}),
 tool('graph_get','登録された設計グラフを取得。更新前にbaseSha256を確認する。',shape({ref}),a=>store.load(a.ref)),
 tool('graph_node','頂点または辺と対応情報を取得。',shape({id,kind,ref},['id']),a=>store.getNode(a.id,a.kind||'node',a.ref)),
 tool('graph_scope','内部グラフ・外部参照・元の辺IDの投影を取得。id省略で全体。',shape({id,ref,kinds:{type:'array',items:str}}),a=>store.scope(a.id||null,a.ref,a.kinds||null)),
 tool('graph_neighbors','生の有向辺を指定方向・深さで探索。',shape({id,ref,direction:{enum:['in','out','both']},depth:{type:'integer',minimum:0,maximum:20},kinds:{type:'array',items:str},limit:{type:'integer',minimum:1,maximum:1000}},['id']),a=>store.neighbors(a.id,{direction:a.direction,depth:a.depth,kinds:a.kinds,limit:a.limit},a.ref)),
 tool('graph_validate','構造・機械判定可能な制約・ソース参照の状態を確認。',shape({ref}),a=>store.validation(a.ref)),
 tool('graph_diff','同一グラフのGit版・作業ツリー間の差分を取得。',shape({from:ref,to:ref}),a=>store.diff(a.from,a.to)),
 tool('graph_links','登録された要素のソース・テスト参照を取得。',shape({id,kind,ref},['id']),a=>store.linkList(a.id,a.kind||'node',a.ref)),
 tool('graph_source','登録済みのソース参照IDから抜粋取得。',shape({id,ref},['id']),a=>store.content(a.id,a.ref)),
 tool('graph_patch_preview','baseSha256とIDベース操作を検証。変更を保存しない。',PATCH_SCHEMA,a=>store.preview(a))
 ];
 if(store.allowWrite)tools.push(tool('graph_analyze_apply','previewの三ハッシュを確認して観測のみを保存。設計は変更しない。',shape({paths,expectedDesign:hash,expectedObserved:{anyOf:[hash,{type:'null'}]},expectedPreview:hash},['expectedDesign','expectedObserved','expectedPreview']),a=>applyAnalysis(store,a),false));
 if(store.allowWrite)tools.push(tool('graph_patch_apply','許可されたグラフへ変更を一括反映。人間の指示を確認し、先にpreviewを行う。',PATCH_SCHEMA,a=>store.apply(a),false));
 return tools
}
// Use the same narrowed set for enumeration and dispatch. This option cannot grant write permission.
function selectTools(tools,names){
 if(names===undefined)return tools;
 if(!Array.isArray(names)||!names.length||new Set(names).size!==names.length||names.some(n=>typeof n!=='string'||!tools.some(t=>t.name===n)))throw Error('MCP --tools: unknown, duplicate, or unavailable tool');
 const allowed=new Set(names);return tools.filter(t=>allowed.has(t.name))
}
function mcpArgs(args){
 const common=[];let names;
 for(let i=0;i<args.length;i++){
  if(args[i]!=='--tools'){common.push(args[i]);continue}
  if(names!==undefined||!args[i+1]||args[i+1].startsWith('-'))throw Error('MCP --tools requires one comma-separated list');
  names=args[++i].split(',');
 }
 return {opts:config(common),names}
}
export function createProtocol(store,names){
 const tools=selectTools(buildTools(store),names);let state='new';const resultMeta={resultType:'complete',_meta:{'io.modelcontextprotocol/serverInfo':serverInfo}};
 return function handle(req){
  const rid=req?.id,hasId=typeof rid==='string'||Number.isSafeInteger(rid),reply=result=>({jsonrpc:'2.0',id:rid,result}),error=(code,message,data)=>({jsonrpc:'2.0',id:hasId?rid:null,error:{code,message,...(data?{data}:{})}});
  if(!req||req.jsonrpc!=='2.0'||typeof req.method!=='string'||(Object.hasOwn(req,'id')&&!hasId))return error(-32600,'Invalid Request');
  const method=req.method,p=req.params||{},version=p._meta?.[metaKey];
  if(!hasId){if(method==='notifications/initialized'&&state==='initializing')state='legacy';return null}
  const isModern=version!==undefined||method==='server/discover'||state==='modern';
  if(isModern){
   if(version!==modern)return error(-32022,'Unsupported protocol version',{supported:versions,requested:version??''});
   if(state==='legacy'||state==='initializing')return error(-32600,'Cannot switch protocol era within connection');
   state='modern';
   if(method==='server/discover')return reply({...resultMeta,supportedVersions:versions,capabilities:{tools:{}},instructions:'グラフの取得・検証・変更案を扱う。設計とコードの整合性を保証するものではない。'});
  }else{
   if(method==='initialize'){if(state!=='new'||typeof p.protocolVersion!=='string')return error(-32602,'Invalid initialize');state='initializing';const negotiated=['2024-11-05','2025-03-26','2025-06-18',legacy].includes(p.protocolVersion)?p.protocolVersion:legacy;return reply({protocolVersion:negotiated,capabilities:{tools:{}},serverInfo})}
   if(method!=='ping'&&state!=='legacy')return error(-32600,'Initialize first')
  }
  const complete=x=>reply(isModern?{...x,...resultMeta}:x);
  if(method==='ping')return complete({});
  if(method==='tools/list')return complete({tools:tools.map(({call,...rest})=>rest)});
  if(method==='tools/call'){
   const t=tools.find(x=>x.name===p.name);if(!t)return error(-32602,'Unknown tool');const args=p.arguments??{};const errs=schemaErrors(args,t.inputSchema);if(errs.length)return error(-32602,'Invalid tool arguments',errs);
   try{const output=t.call(args);return complete({content:[{type:'text',text:JSON.stringify(output)}],isError:false})}
   catch(e){return complete({content:[{type:'text',text:JSON.stringify({code:e.code||'INTERNAL',message:e instanceof GraphError?e.message:'処理エラー',diagnostics:e.diagnostics||[]})}],isError:true})}
  }
  return error(-32601,'Method not found')
 }
}
try{
 const {opts,names}=mcpArgs(process.argv.slice(2));if(opts.allowWrite&&!process.argv.includes('--root'))throw Error('書込み許可には --root が必要');
 const handle=createProtocol(new ProjectStore(opts),names);
 const rl=readline.createInterface({input:process.stdin,crlfDelay:Infinity,terminal:false});
 rl.on('line',line=>{if(!line.trim())return;let response;if(Buffer.byteLength(line)>2*1024*1024){response={jsonrpc:'2.0',id:null,error:{code:-32600,message:'Request too large'}}}else{let req;try{req=JSON.parse(line)}catch{response={jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}}}if(!response)response=handle(req)}if(response)process.stdout.write(JSON.stringify(response)+'\n')})
}catch(e){console.error(e.message);process.exitCode=1}
