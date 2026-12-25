import {analyzeJava} from './java-analysis.mjs';
import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';
import {GraphError,assertGraph,pathAllowed} from './core.mjs';import {sha} from './store.mjs';
const require=createRequire(import.meta.url);
const EXT=/\.(?:js|jsx|mjs|cjs|ts|tsx|mts|cts|java)$/i,TS=/\.(?:ts|tsx|mts|cts)$/i;
const excluded=new Set(['.git','.hg','.svn','node_modules','dist','build','target','coverage','vendor','.next','.cache','graphs']);
const maxFiles=200,maxFile=512*1024,maxTotal=8*1024*1024;
const id=(prefix,value)=>prefix+'-'+sha(value).slice(0,24);
const textDecoder=new TextDecoder('utf-8',{fatal:true});
const own=(x,k)=>Object.hasOwn(x,k);
const fns=new Set(['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression','ObjectMethod','ClassMethod','ClassPrivateMethod']);
export function parserAdapter(){
 try{const parser=require('@babel/parser'),traversePkg=require('@babel/traverse');return {name:'@babel/parser + @babel/traverse',parse:(text,file)=>parser.parse(text,{sourceType:'unambiguous',sourceFilename:file,plugins:[...(TS.test(file)?['typescript']:[]),...(/\.(?:jsx|tsx|js)$/i.test(file)?['jsx']:[])]}),traverse:traversePkg.default||traversePkg}}
 catch(e){const bundle=process.env.GW_BABEL_BUNDLE;if(bundle){const b=require(bundle);return {name:'Babel test adapter (explicit local bundle)',parse:(text,file)=>b.babelParse(text,file),traverse:b.traverse.default||b.traverse}}
 throw new GraphError('JavaScript/TypeScript解析には @babel/parser と @babel/traverse が必要です。READMEのインストール手順を参照してください。','PARSER_MISSING',503)}
}
function safeLabel(node){
 if(!node)return 'unknown';if(node.type==='Identifier'||node.type==='PrivateName')return node.name||'#'+node.id?.name;if(node.type==='StringLiteral')return node.value;if(node.type==='NumericLiteral')return String(node.value);return '[computed]'
}
const span=n=>({startLine:n.loc?.start.line||1,endLine:n.loc?.end.line||n.loc?.start.line||1});
const calleeName=n=>!n?'unknown':n.type==='Identifier'?n.name:n.type==='MemberExpression'||n.type==='OptionalMemberExpression'?calleeName(n.object)+(n.computed?'['+safeLabel(n.property)+']':'.'+safeLabel(n.property)):n.type==='ThisExpression'?'this':n.type==='Super'?'super':n.type==='Import'?'import()':n.type==='FunctionExpression'||n.type==='ArrowFunctionExpression'?'(inline function)':n.type;
const cleanRel=p=>p.split(path.sep).join('/');
function isExcluded(p){return p.split('/').some(x=>excluded.has(x.toLowerCase())||/^\.env(?:\.|$)/i.test(x)||/^\./.test(x))}
function gather(store,paths){
 if(!Array.isArray(paths)||!paths.length||paths.length>30)throw new GraphError('解析対象の相対ディレクトリ/ファイルを1~30件指定してください','ANALYSIS_PATH',400);
 const files=new Map(),diag=[];let total=0,seen=0,stopped=false;
 function add(rel,explicit=false){
  if(stopped)return;if(!pathAllowed(rel)||isExcluded(rel)){if(explicit)diag.push({path:rel,code:'EXCLUDED',message:'許可されたソース対象ではありません'});return}
  let resolved,stat;try{resolved=store.resolved(rel);stat=fs.lstatSync(path.join(store.root,...rel.split('/')));if(stat.isSymbolicLink()){diag.push({path:rel,code:'SYMLINK',message:'シンボリックリンクは解析しません'});return}}catch(e){diag.push({path:rel,code:'UNREADABLE',message:'対象を読み取れない、またはルート外'});return}
  if(stat.isDirectory()){let entries;try{entries=fs.readdirSync(resolved,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en'))}catch{diag.push({path:rel,code:'UNREADABLE',message:'ディレクトリ読み取り失敗'});return}
  for(const e of entries){if(stopped)break;if(++seen>5000){diag.push({path:rel,code:'SCAN_LIMIT',message:'探索上限5000項目'});stopped=true;break}add(rel+'/'+e.name)}return}
  if(!stat.isFile()||!EXT.test(rel)||/\.d\.[cm]?ts$/i.test(rel))return;
  if(files.has(rel))return;
  if(files.size>=maxFiles){diag.push({path:rel,code:'FILE_LIMIT',message:'最大200ファイル'});stopped=true;return}
  if(stat.size>maxFile||total+stat.size>maxTotal){diag.push({path:rel,code:'SIZE_LIMIT',message:'解析サイズ上限'});return}
  try{const raw=fs.readFileSync(resolved);if(raw.length>maxFile||total+raw.length>maxTotal)throw Error();const text=textDecoder.decode(raw);if(text.includes('\0'))throw Error();files.set(rel,{rel,text,hash:sha(raw)});total+=raw.length}catch{diag.push({path:rel,code:'UNREADABLE',message:'UTF-8読み取り失敗'})}
 }
 [...new Set(paths)].sort().forEach(p=>add(p,true));return {files,diagnostics:diag,total}
}
const sourceLink=(elementId,kind,file,node,symbol,ordinal='')=>({id:id('l',elementId+'|'+file.rel+'|'+ordinal),target:{kind,id:elementId},role:'source',path:file.rel,language:TS.test(file.rel)?'typescript':'javascript',symbol,span:span(node),sha256:file.hash});
function declaredName(p){
 const n=p.node,pp=p.parentPath?.node;
 if(n.type==='FunctionDeclaration'||n.type==='FunctionExpression'&&n.id)return n.id?.name||'(anonymous)';
 if(n.type==='ClassMethod'||n.type==='ClassPrivateMethod'||n.type==='ObjectMethod')return safeLabel(n.key);
 if(pp?.type==='VariableDeclarator'&&pp.id.type==='Identifier')return pp.id.name;
 if(pp?.type==='ObjectProperty'||pp?.type==='ClassProperty')return safeLabel(pp.key);
 if(pp?.type==='ExportDefaultDeclaration')return 'default';
 return '(callback)'
}
function scopeQualifier(p){
 const parents=[];for(let x=p.parentPath;x;x=x.parentPath){
  const n=x.node;if(fns.has(n.type))parents.unshift(declaredName(x));else if(n.type==='ClassDeclaration'||n.type==='ClassExpression')parents.unshift(n.id?.name||'(class)');
 }return parents
}
function bindingDefinition(b,byAst){
 if(!b||b.constant===false)return null;
 const p=b.path;if(byAst.has(p.node))return byAst.get(p.node);
 if(p.node.type==='VariableDeclarator'&&p.node.init&&byAst.has(p.node.init))return byAst.get(p.node.init);
 return null
}
function resolveRelative(file,request,files){
 if(typeof request!=='string'||!request.startsWith('.')||request.includes('\\')||request.includes('\0'))return null;
 const base=path.posix.normalize(path.posix.join(path.posix.dirname(file),request));if(base.startsWith('../')||path.posix.isAbsolute(base))return null;
 const candidates=[base,...['.js','.jsx','.mjs','.cjs','.ts','.tsx','.mts','.cts'].map(e=>base+e),...['.js','.jsx','.mjs','.cjs','.ts','.tsx'].map(e=>base+'/index'+e)];
 const matches=[...new Set(candidates)].filter(p=>files.has(p));
 return matches.length===1?matches[0]:null
}
function exportMaps(files,traverse,byAst){
 const maps=new Map();
 for(const f of files.values()){
  const m=new Map(),cjs=[];let cjsAmbiguous=false;maps.set(f.rel,m);
  const assign=(name,target)=>{if(!target)return;if(m.has(name)&&m.get(name)!==target)m.set(name,null);else m.set(name,target)};
  traverse(f.ast,{
   ExportNamedDeclaration(p){const n=p.node;if(n.source||n.exportKind==='type')return;
    if(n.declaration?.type==='FunctionDeclaration')assign(n.declaration.id?.name,bindingDefinition(p.scope.getBinding(n.declaration.id?.name),byAst));
    if(n.declaration?.type==='VariableDeclaration')for(const d of n.declaration.declarations)if(d.id.type==='Identifier')assign(d.id.name,bindingDefinition(p.scope.getBinding(d.id.name),byAst));
    for(const spec of n.specifiers||[])if(spec.type==='ExportSpecifier'&&spec.exportKind!=='type')assign(safeLabel(spec.exported),bindingDefinition(p.scope.getBinding(spec.local.name),byAst))
   },
   ExportDefaultDeclaration(p){const n=p.node.declaration;assign('default',byAst.get(n)||(n.type==='Identifier'?bindingDefinition(p.scope.getBinding(n.name),byAst):null))},
   AssignmentExpression(p){
    // Only straightforward top-level CommonJS exports; ambiguous reassignment is not inferred.
    const {left,right}=p.node,expression=calleeName(left);
    if(!/^(?:module\.exports|exports)(?:[.\[]|$)/.test(expression))return;
    if((expression.startsWith('module.')&&p.scope.getBinding('module'))||(expression.startsWith('exports')&&p.scope.getBinding('exports')))return;
    if(!p.parentPath?.isExpressionStatement()||!p.parentPath.parentPath?.isProgram()||p.node.operator!=='='||expression!=='module.exports'||right.type!=='ObjectExpression'){cjsAmbiguous=true;return}
    if(expression==='module.exports'&&right.type==='ObjectExpression'&&!p.scope.getBinding('module')){const entry=[];for(const prop of right.properties)if(prop.type==='ObjectProperty'&&!prop.computed)entry.push([safeLabel(prop.key),prop.value.type==='Identifier'?bindingDefinition(p.scope.getBinding(prop.value.name),byAst):byAst.get(prop.value)]);cjs.push(entry)}
   }
  });
  if(cjs.length===1&&!cjsAmbiguous)for(const [name,target] of cjs[0])assign(name,target)
 }
 return maps
}
function importedDefinition(binding,property,file,files,exports){
 if(!binding)return null;
 const p=binding.path,n=p.node;
 if(['ImportSpecifier','ImportDefaultSpecifier','ImportNamespaceSpecifier'].includes(n.type)){
  if(binding.constantViolations?.length)return null;
  const decl=p.parentPath.node;if(decl.importKind==='type'||n.importKind==='type')return null;
  const target=resolveRelative(file.rel,decl.source.value,files);if(!target)return null;
  const name=n.type==='ImportNamespaceSpecifier'?property:n.type==='ImportDefaultSpecifier'?'default':safeLabel(n.imported);
  if(!name||n.type!=='ImportNamespaceSpecifier'&&property)return null;return exports.get(target)?.get(name)||null;
 }
 if(binding.constant===false)return null;
 // CJS static destructuring or namespace require, when require is not shadowed.
 const decl=p.isVariableDeclarator()?p:p.findParent(x=>x.isVariableDeclarator());const d=decl?.node;
 if(d?.init?.type==='CallExpression'&&d.init.callee.type==='Identifier'&&d.init.callee.name==='require'&&!decl.scope.getBinding('require')&&d.init.arguments.length===1&&d.init.arguments[0].type==='StringLiteral'){
  const target=resolveRelative(file.rel,d.init.arguments[0].value,files);if(!target)return null;
  if(property&&d.id.type==='Identifier')return exports.get(target)?.get(property)||null;
  if(!property&&d.id.type==='ObjectPattern'){const local=binding.identifier?.name;const pr=d.id.properties.find(x=>x.type==='ObjectProperty'&&!x.computed&&x.value.type==='Identifier'&&x.value.name===local);if(pr)return exports.get(target)?.get(safeLabel(pr.key))||null}
 }return null
}
export function analyzeCode(store,paths=['src'],adapter=null){
 const scan=gather(store,paths),files=new Map(),diagnostics=[...scan.diagnostics],nodes=[],edges=[],links=[],byAst=new Map(),moduleByFile=new Map(),counters=new Map(),callCounts=new Map(),unresolvedCounts=new Map();
 const javaInputs=new Map([...scan.files].filter(([p])=>/\.java$/i.test(p))),jsInputs=[...scan.files.values()].filter(f=>!/\.java$/i.test(f.rel));
 if(jsInputs.length&&!adapter)adapter=parserAdapter();
 for(const file of jsInputs)try{const ast=adapter.parse(file.text,file.rel);if(ast.errors?.length)throw Error('parse errors');files.set(file.rel,{...file,ast})}catch(e){diagnostics.push({path:file.rel,code:'PARSE_ERROR',line:e.loc?.line||null,message:'構文解析できなかったファイル。関係は推測しません。'})}
 const graphId='observed-'+sha(store.file).slice(0,16);
 for(const f of files.values()){
  const mid=id('m',f.rel);moduleByFile.set(f.rel,mid);nodes.push({id:mid,label:f.rel,kind:'module',actor:'software',evidence:{method:'static-analysis',note:'ファイルの構文解析'},attrs:{path:f.rel,symbol:'(module)'}});
  links.push({id:id('l',mid),target:{kind:'node',id:mid},role:'source',path:f.rel,language:TS.test(f.rel)?'typescript':'javascript',symbol:'(module)',sha256:f.hash,span:{startLine:1,endLine:Math.max(1,f.text.split(/\r?\n/).length-(f.text.endsWith('\n')?1:0))}});
  adapter.traverse(f.ast,{Function(p){
    const name=declaredName(p),qualified=[...scopeQualifier(p),name].join('.'),key=f.rel+'|'+qualified,ordinal=(counters.get(key)||0)+1;counters.set(key,ordinal);
    const fid=id('f',key+'|'+ordinal),parentPath=p.findParent(x=>fns.has(x.node.type)),parent=parentPath?byAst.get(parentPath.node)?.id||mid:mid;
    const info={id:fid,label:qualified+(ordinal>1?' #'+ordinal:''),kind:'function',parentId:parent,actor:'software',evidence:{method:'static-analysis',note:name==='(callback)'?'無名関数: 構造内の順序で識別':'構文上の関数定義'},attrs:{path:f.rel,symbol:qualified,ordinal,anonymous:name==='(callback)'}};
    nodes.push(info);links.push(sourceLink(fid,'node',f,p.node,qualified,String(ordinal)));byAst.set(p.node,info)
  }});
 }
 const exports=files.size?exportMaps(files,adapter.traverse,byAst):new Map();
 let resolvedCount=0,unresolvedCount=0;
 for(const f of files.values()){
  const processCall=p=>{
   const n=p.node,callee=n.callee;
   if(callee?.type==='Import')return; // dynamic module load is not a known function call
   if(callee?.type==='Identifier'&&callee.name==='require'&&!p.scope.getBinding('require'))return;
   const outer=p.findParent(x=>fns.has(x.node.type)),caller=outer?byAst.get(outer.node)?.id||moduleByFile.get(f.rel):moduleByFile.get(f.rel);
   const expression=calleeName(callee);let target=null;
   if(callee?.type==='Identifier'){
    const binding=p.scope.getBinding(callee.name);
    target=bindingDefinition(binding,byAst)||importedDefinition(binding,null,f,files,exports)
   }else if(callee&&(callee.type==='MemberExpression'||callee.type==='OptionalMemberExpression')&&callee.object.type==='Identifier'&&!callee.computed&&callee.property.type==='Identifier'){
    target=importedDefinition(p.scope.getBinding(callee.object.name),callee.property.name,f,files,exports)
   }else if(byAst.has(callee))target=byAst.get(callee);
   let targetId,kind,evidence;
   if(n.type==='NewExpression')target=null;
   if(target){targetId=target.id;kind='call';evidence={method:'static-analysis',note:'構文と字句束縛に基づく直接呼び出し候補。実行時の発生・順序は保証しない。'};resolvedCount++}
   else{const key=caller+'|'+expression,targetKey=id('u',key);targetId=targetKey;kind='unresolved-call';evidence={method:'static-analysis',note:'具体的な呼び出し先を解決できなかった。'};unresolvedCount++;if(!unresolvedCounts.has(key)){unresolvedCounts.set(key,0);nodes.push({id:targetId,parentId:moduleByFile.get(f.rel),label:'未解決: '+expression,kind:'unresolved',evidence,attrs:{expression}})}unresolvedCounts.set(key,unresolvedCounts.get(key)+1)}
   const k=caller+'|'+targetId+'|'+kind,ordinal=(callCounts.get(k)||0)+1;callCounts.set(k,ordinal);const eid=id('e',k+'|'+ordinal);
   edges.push({id:eid,source:{nodeId:caller},target:{nodeId:targetId},kind,label:expression,evidence,attrs:{callSite:span(n),conditional:true}});links.push(sourceLink(eid,'edge',f,n,expression,String(ordinal)))
  };
  adapter.traverse(f.ast,{CallExpression:processCall,OptionalCallExpression:processCall,NewExpression:processCall});
 }
 const java=javaInputs.size?analyzeJava(javaInputs):null;if(java){nodes.push(...java.nodes);edges.push(...java.edges);links.push(...java.links);diagnostics.push(...java.diagnostics);resolvedCount+=java.resolvedCalls;unresolvedCount+=java.unresolvedCalls}
 const graph={schemaVersion:'0.1',graphId,title:'ソースコードの観測グラフ',role:'observed',nodes,edges,links,attrs:{analysis:{adapter:[adapter?.name,java?'JDK compiler AST + symbol attribution':null].filter(Boolean).join(' + ')||'none',paths:[...paths],files:[...files.values()].map(f=>({path:f.rel,sha256:f.hash})).concat(java?.files||[]),scannedFiles:scan.files.size,parsedFiles:files.size+(java?.files.length||0),... (java?{dispatchCalls:java.dispatchCalls,constructCalls:java.constructCalls}:{}),resolvedCalls:resolvedCount,unresolvedCalls:unresolvedCount,diagnostics,limitations:['静的に束縛を解決できる直接呼出しが対象','型推論、動的ディスパッチ、DI、非同期順序、イベント実行、JSX描画、継承、再エクスポートは自動保証しない','外部パッケージや未解析ファイルは解決しない']}}};
 return assertGraph(graph)
}
