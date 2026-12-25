import {createTask,checkTask,impactCurrent,impactGit,impactPatch} from './planning.mjs';
import {previewAnalysis,applyAnalysis,loadObserved,observedStore,compareImplementation} from './observation.mjs';
import fs from 'node:fs';
import {ProjectStore,DEMO_ROOT,readPatch} from './store.mjs';
function argParse(args){const opts={},pos=[];const values=new Set(['root','file','ref','from','to','direction','depth','kind','limit','title','id','type','paths','expect-design','expect-observed','expect-preview','nodes','goal' ]);const flags=new Set(['json','dry-run','apply']);for(let i=0;i<args.length;i++){const a=args[i];if(a.startsWith('--')){const key=a.slice(2);if(values.has(key)){if(i===args.length-1||args[i+1].startsWith('--'))throw Error('引数値が必要: '+a);opts[key]=args[++i]}else if(flags.has(key))opts[key]=true;else throw Error('不明な引数: '+a)}else pos.push(a)}return {opts,pos}}
try{
 const {opts:o,pos}=argParse(process.argv.slice(2)),[cmd,id]=pos;const root=o.root||DEMO_ROOT,file=o.file||'graphs/design.graph.json';let result;
 if(!cmd||cmd==='help'){console.log('Graph Workbench CLI\nget | init | node ID | edge ID | scope [ID] | neighbors ID | validate | diff | links ID | source LINK | observed | observed-source LINK | implementation | task --nodes ID[,ID] | check-task FILE | impact --nodes ID[,ID] | impact-git | impact-patch FILE | analyze [--paths src] | patch PATH --dry-run|--apply\n--root ROOT --file REL --ref worktree|REF --from REF --to REF --json');process.exit(0)}
 const store=new ProjectStore({root,file,allowWrite:o.apply===true||cmd==='init'}),ref=o.ref||'worktree';
 switch(cmd){
 case 'task':result=createTask(store,{nodeIds:o.nodes?.split(',')||(id?[id]:[]),goal:o.goal||'',paths:o.paths?.split(',')||['src']});break;
 case 'check-task':{if(!id)throw Error('実装指示JSONファイルが必要');const saved=readPatch(id);result=checkTask(store,saved.ok===true?saved.result:saved);if(result.status==='blocked')process.exitCode=5;break}
 case 'impact':result=impactCurrent(store,{nodeIds:o.nodes?.split(',')||(id?[id]:[]),paths:o.paths?.split(',')||[],depth:Number(o.depth??3)});break;
 case 'impact-git':result=impactGit(store,{from:o.from||'HEAD',to:o.to||'worktree',depth:Number(o.depth??3)});break;
 case 'impact-patch':if(!id)throw Error('パッチファイルが必要');result=impactPatch(store,readPatch(id),{depth:Number(o.depth??3)});break;
 case 'analyze':{const request={paths:o.paths?.split(',')||['src'],expectedDesign:o['expect-design'],expectedObserved:o['expect-observed']==='null'?null:o['expect-observed'],expectedPreview:o['expect-preview']};if(o.apply&&!o.root)throw Error('書込みには明示的な --root が必要');result=o.apply?applyAnalysis(store,request):previewAnalysis(store,request);break}
 case 'observed':result=loadObserved(store);break;
 case 'observed-source':loadObserved(store);result=observedStore(store).content(id);break;
 case 'implementation':result=compareImplementation(store);break;
 case 'get':result=store.load(ref);break;
 case 'init':if(!o.root||!o.file)throw Error('initには明示的な--rootと--fileが必要');result=store.init({schemaVersion:'0.1',graphId:o.id||'new-graph',title:o.title||'新規グラフ',role:'design',nodes:[],edges:[]});break;
 case 'node':case 'edge':result=store.getNode(id,cmd,ref);break;
 case 'scope':result=store.scope(id||null,ref,o.kind?[o.kind]:null);break;
 case 'neighbors':result=store.neighbors(id,{direction:o.direction||'both',depth:o.depth===undefined?2:Number(o.depth),limit:o.limit===undefined?500:Number(o.limit),kinds:o.kind?[o.kind]:null},ref);break;
 case 'validate':result=store.validation(ref);if(!result.valid)process.exitCode=5;break;
 case 'diff':result=store.diff(o.from||'HEAD',o.to||'worktree');break;
 case 'links':result=store.linkList(id,o.type==='edge'?'edge':'node',ref);break;
 case 'source':result=store.content(id,ref);break;
 case 'patch':if(!id||o.apply===o['dry-run']||(!o.apply&&!o['dry-run']))throw Error('--apply または --dry-run の一方を指定してください');if(o.apply&&!o.root)throw Error('書込みには明示的な --root が必要です');result=o.apply?store.apply(readPatch(id)):store.preview(readPatch(id));break;
 default:throw Error('不明なコマンド: '+cmd)
 }
 console.log(JSON.stringify({ok:true,result},null,2))
}catch(e){const status=e.status,exit=status===409?3:status===403||e.code==='IO'?4:2;console.error(JSON.stringify({ok:false,error:{code:e.code||'INVALID',message:e.message,diagnostics:e.diagnostics||[]}}));process.exitCode=exit}
