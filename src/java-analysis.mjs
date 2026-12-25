import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';import {sha} from './store.mjs';import {GraphError} from './core.mjs';
const helper=fileURLToPath(new URL('./java/GraphProbe.java',import.meta.url)),id=(prefix,value)=>prefix+'-'+sha(value).slice(0,24);
export function analyzeJava(inputs){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'gw-java-')),nodes=[],edges=[],links=[],files=[],diagnostics=[],defs=new Map(),mod=new Map(),seen=new Map(),unresolved=new Set();let resolvedCalls=0,unresolvedCalls=0,dispatchCalls=0,constructCalls=0;
 const info=(note)=>({method:'static-analysis',note});
 const link=(target,kind,file,symbol,startLine,endLine)=>({id:id('l',target+'|java'),target:{kind,id:target},role:'source',language:'java',path:file.rel,symbol,span:{startLine,endLine},sha256:file.hash});
 try{
  fs.mkdirSync(path.join(root,'empty'));fs.mkdirSync(path.join(root,'sources'));for(const f of inputs.values()){const p=path.join(root,'sources',...f.rel.split('/'));fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,f.text,'utf8')}
  fs.writeFileSync(path.join(root,'manifest.txt'),[...inputs.keys()].join('\n')+'\n','utf8');
  // Restrict classpath/sourcepath to empty directory. Do not load project build scripts or compile project bytecode.
  const env={...process.env};for(const key of Object.keys(env))if(['JAVA_TOOL_OPTIONS','JDK_JAVA_OPTIONS','_JAVA_OPTIONS','CLASSPATH','JDK_JAVAC_OPTIONS'].includes(key.toUpperCase()))delete env[key];
  const p=spawnSync('java',['-Xmx384m',helper,root],{cwd:root,encoding:'utf8',timeout:30000,maxBuffer:12*1024*1024,windowsHide:true,shell:false,env});
  if(p.error||p.status!==0)throw new GraphError('Java解析にはJDK 17以降が必要です。コンパイラ起動/解析に失敗しました。','JAVA_ANALYZER_FAILED',503);
  const rows=p.stdout.trimEnd().split(/\r?\n/).filter(Boolean).map(row=>row.split('\t').map(x=>Buffer.from(x,'base64').toString('utf8')));
  const span=(a,b)=>({startLine:Number(a),endLine:Number(b)});
  for(const r of rows){if(r[0]==='D'){diagnostics.push({path:r[1],code:r[2],line:Number(r[3])||null,message:r[4]});continue}if(r[0]!=='F')continue;const f=inputs.get(r[1]);if(!f)continue;files.push({path:f.rel,sha256:f.hash});const mid=id('m',f.rel);mod.set(f.rel,mid);nodes.push({id:mid,label:f.rel,kind:'module',actor:'software',evidence:info('Javaコンパイラ構文解析'),attrs:{path:f.rel,symbol:'(module)'}});links.push(link(mid,'node',f,'(module)',1,Math.max(1,f.text.split(/\r?\n/).length-(f.text.endsWith('\n')?1:0))))}
  for(const r of rows){if(r[0]!=='N')continue;const [,key,rel,kind,symbol,parent,a,b]=r,f=inputs.get(rel);if(!mod.has(rel)||!f)continue;const k=rel+'|'+symbol,ordinal=(seen.get(k)||0)+1;seen.set(k,ordinal);const nid=id(kind==='class'?'jclass':'jfn',k+'|'+ordinal);defs.set(key,nid);nodes.push({id:nid,label:symbol+(ordinal>1?' #'+ordinal:''),kind,parentId:defs.get(parent)||mod.get(rel),actor:'software',evidence:info('Java構文上の宣言'),attrs:{path:rel,symbol,ordinal}});links.push(link(nid,'node',f,symbol,Number(a),Number(b)))}
  for(const r of rows){if(r[0]!=='C')continue;const [,rel,owner,target,kind,name,a,b]=r,f=inputs.get(rel);if(!mod.has(rel)||!f)continue;const caller=defs.get(owner)||mod.get(rel);let dst=defs.get(target),edgeKind=kind;
   if(!dst){edgeKind='unresolved-call';dst=id('ju',caller+'|'+name);unresolvedCalls++;if(!unresolved.has(dst)){unresolved.add(dst);nodes.push({id:dst,label:'未解決: '+name,kind:'unresolved',parentId:mod.get(rel),evidence:info('外部型・不明な束縛または解析エラー'),attrs:{expression:name}})}}
   else if(kind==='call')resolvedCalls++;else if(kind==='dispatch-call')dispatchCalls++;else if(kind==='construct')constructCalls++;
   const k=caller+'|'+dst+'|'+edgeKind,ordinal=(seen.get(k)||0)+1;seen.set(k,ordinal);const eid=id('je',k+'|'+ordinal);edges.push({id:eid,source:{nodeId:caller},target:{nodeId:dst},kind:edgeKind,label:name,evidence:info(edgeKind==='call'?'コンパイラで束縛された非仮想の呼出し候補':edgeKind==='dispatch-call'?'静的宣言先。動的ディスパッチの実体は未確定、直接呼出しとしては検証しない':edgeKind==='construct'?'コンストラクター候補':'呼出し先未確定'),attrs:{callSite:span(a,b),conditional:true}});links.push(link(eid,'edge',f,name,Number(a),Number(b)))
  }
  return {nodes,edges,links,files,diagnostics,resolvedCalls,unresolvedCalls,dispatchCalls,constructCalls}
 }finally{fs.rmSync(root,{recursive:true,force:true})}
}
