import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {GraphError,assertGraph,canonical,applyPatch,diff,rules,projection,neighbors,getElement,pathAllowed,validate as structure} from './core.mjs';
export const DEMO_ROOT=fileURLToPath(new URL('../examples/demo-project/',import.meta.url));
export const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const MAX_GRAPH=4*1024*1024,MAX_SOURCE=512*1024,MAX_PATCH=2*1024*1024;
const fail=(message,code='IO',status=400)=>{throw new GraphError(message,code,status)};
const contains=(root,p)=>{const rel=path.relative(root,p);return rel===''||(!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel))};
const secretPath=p=>p.split('/').some(s=>/^\.graph-private$/i.test(s)||/^\.git$/i.test(s)||/^\.env(?:\.|$)/i.test(s)||/^(id_rsa|id_ed25519|credentials(?:\.json)?|secrets(?:\.json)?|\.npmrc|\.netrc)$/i.test(s)||/\.(pem|key|pfx|p12|kdbx)$/i.test(s));
function decode(data){let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(data)}catch{fail('UTF-8テキストではありません','NOT_TEXT',422)}if(s.includes('\0'))fail('バイナリを読み取れません','NOT_TEXT',422);return s}
function boundedRead(file,limit){const fd=fs.openSync(file,'r');try{const stat=fs.fstatSync(fd);if(!stat.isFile())fail('通常ファイルではありません','UNSAFE_PATH',403);if(stat.size>limit)fail('ファイルサイズ上限を超えています','SIZE_LIMIT',413);const out=Buffer.alloc(stat.size+1);let n=0;while(n<out.length){const c=fs.readSync(fd,out,n,out.length-n,null);if(!c)break;n+=c}if(n>stat.size)fail('読み取り中にファイルが変化しました','CONFLICT',409);return out.subarray(0,n)}finally{fs.closeSync(fd)}}
function parse(data){try{return JSON.parse(decode(data))}catch(e){if(e instanceof GraphError)throw e;fail('JSONを解析できません','INVALID_JSON',422)}}
function git(root,args,max=MAX_GRAPH){const r=spawnSync('git',['-C',root,...args],{encoding:'buffer',maxBuffer:max,timeout:8000,windowsHide:true,shell:false,env:{...process.env,GIT_TERMINAL_PROMPT:'0',GIT_OPTIONAL_LOCKS:'0'}});if(r.error||r.status!==0)fail('Gitの読み取りに失敗しました。リポジトリ・ref・ファイルを確認してください','GIT_READ',422);return r.stdout}
export class ProjectStore{
 constructor({root=DEMO_ROOT,file='graphs/design.graph.json',allowWrite=false}={}){
  try{this.root=fs.realpathSync(root)}catch{fail('プロジェクトルートが見つかりません','ROOT',404)}
  if(!fs.statSync(this.root).isDirectory())fail('プロジェクトルートはディレクトリである必要があります','ROOT',400);
  if(!pathAllowed(file)||secretPath(file)||!file.endsWith('.json'))fail('グラフの相対JSONパスを指定してください','GRAPH_PATH',403);
  this.file=file;this.allowWrite=allowWrite;
 }
 resolved(rel,{missing=false,source=false}={}){
  if(!pathAllowed(rel)||secretPath(rel))fail('許可されていないパスです','UNSAFE_PATH',403);
  const target=path.resolve(this.root,...rel.split('/'));if(!contains(this.root,target))fail('ルート外は参照できません','UNSAFE_PATH',403);
  let actual;
  try{actual=fs.realpathSync(target)}catch(e){if(!missing||e.code!=='ENOENT')throw e;const parent=fs.realpathSync(path.dirname(target));actual=path.join(parent,path.basename(target))}
  if(!contains(this.root,actual))fail('シンボリックリンク等でルート外を参照しています','UNSAFE_PATH',403);
  const relative=path.relative(this.root,actual).split(path.sep).join('/');if(secretPath(relative))fail('秘密情報用パスの読み取りは無効です','UNSAFE_PATH',403);
  return actual
 }
 commit(ref){if(typeof ref!=='string'||ref.length>200||!/^[A-Za-z0-9][A-Za-z0-9._/~^+-]*$/.test(ref)||ref.includes('..'))fail('Git refの形式が不正です','REF',400);
  const top=decode(git(this.root,['rev-parse','--show-toplevel'],8192)).trim();const topReal=fs.realpathSync.native(top),rootReal=fs.realpathSync.native(this.root);if(topReal!==rootReal){const a=fs.statSync(topReal,{bigint:true}),b=fs.statSync(rootReal,{bigint:true});if(a.ino===0n||a.dev!==b.dev||a.ino!==b.ino)fail('Git比較にはリポジトリルートを指定してください','ROOT',400)}
  const id=decode(git(this.root,['rev-parse','--verify','--end-of-options',ref+'^{commit}'],8192)).trim();if(!/^[a-f0-9]{40}([a-f0-9]{24})?$/.test(id))fail('コミットの解決に失敗しました','REF',400);return id
 }
 blob(rel,commit,max){if(!pathAllowed(rel)||secretPath(rel))fail('許可されていないパスです','UNSAFE_PATH',403);return git(this.root,['show',commit+':'+rel],max)}
 load(ref='worktree'){
  let data,commit=null;if(ref==='worktree'){try{data=boundedRead(this.resolved(this.file),MAX_GRAPH)}catch(e){if(e instanceof GraphError)throw e;fail('グラフを読み取れません','NOT_FOUND',404)}}else{commit=this.commit(ref);data=this.blob(this.file,commit,MAX_GRAPH)}
  const graph=assertGraph(parse(data));return {graph,baseSha256:sha(data),file:this.file,ref:commit||'worktree'}
 }
 init(graph){
  if(!this.allowWrite)fail('書込みが許可されていません','FORBIDDEN',403);assertGraph(graph);const target=this.resolved(this.file,{missing:true});const bytes=canonical(graph);if(Buffer.byteLength(bytes)>MAX_GRAPH)fail('グラフサイズ上限','SIZE_LIMIT',413);
  try{fs.writeFileSync(target,bytes,{flag:'wx'})}catch(e){if(e.code==='EEXIST')fail('既存グラフを上書きしません','CONFLICT',409);throw e}return this.load()
 }
 preview(patch){const g=this.load();const next=applyPatch(g.graph,g.baseSha256,patch);const text=canonical(next);if(Buffer.byteLength(text)>MAX_GRAPH)fail('グラフサイズ上限','SIZE_LIMIT',413);return {baseSha256:g.baseSha256,nextSha256:sha(text),graph:next,diff:diff(g.graph,next),rules:rules(next)}}
 apply(patch){
  if(!this.allowWrite)fail('書込みが許可されていません','FORBIDDEN',403);
  const file=this.resolved(this.file),lock=file+'.gw-lock';let fd=null,tmp=null;
  try{
   try{fd=fs.openSync(lock,'wx',0o600)}catch(e){if(e.code==='EEXIST')fail('他のGraph Workbench更新が進行中、またはロックが残っています','CONFLICT',409);throw e}
   const result=this.preview(patch);const bytes=canonical(result.graph);tmp=file+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';
   fs.writeFileSync(tmp,bytes,{flag:'wx',mode:fs.statSync(file).mode&0o777});
   if(this.resolved(this.file)!==file||sha(boundedRead(file,MAX_GRAPH))!==result.baseSha256)fail('更新前にファイルが変化しました','CONFLICT',409);
   fs.renameSync(tmp,file);tmp=null;return {...result,baseSha256:result.nextSha256,previousSha256:result.baseSha256}
  }finally{if(tmp)try{fs.unlinkSync(tmp)}catch{}if(fd!==null){fs.closeSync(fd);try{fs.unlinkSync(lock)}catch{}}}
 }
 getNode(id,kind='node',ref='worktree'){const s=this.load(ref);return {...getElement(s.graph,id,kind),baseSha256:s.baseSha256,ref:s.ref}}
 scope(id=null,ref='worktree',kinds=null){const s=this.load(ref);return {...projection(s.graph,id,kinds),baseSha256:s.baseSha256,ref:s.ref}}
 neighbors(id,opts={},ref='worktree'){const s=this.load(ref);return {...neighbors(s.graph,id,opts),baseSha256:s.baseSha256,ref:s.ref}}
 changedPaths(from='HEAD',to='worktree'){
  const base=this.commit(from),tip=to==='worktree'?null:this.commit(to);
  const args=['diff','--no-ext-diff','--no-textconv','--no-renames','--name-only','-z',base,...(tip?[tip]:[]),'--'];
  const get=argv=>new TextDecoder('utf-8',{fatal:true}).decode(git(this.root,argv,2*1024*1024)).split('\0').filter(Boolean);
  const all=[...get(args),...(!tip?get(['ls-files','--others','--exclude-standard','-z','--']):[])];
  const filtered=[...new Set(all.filter(p=>pathAllowed(p)&&!secretPath(p)))].sort();
  if(filtered.length>2000)fail('変更ファイルが多すぎます。比較を分割してください','SIZE_LIMIT',413);
  return {paths:filtered,excludedCount:new Set(all).size-filtered.length,from:base,to:tip||'worktree'}
 }
 diff(from='HEAD',to='worktree'){const before=this.load(from),after=this.load(to);return {before,after,diff:diff(before.graph,after.graph)}}
 linkList(id,kind='node',ref='worktree'){const s=this.load(ref);return getElement(s.graph,id,kind).links.map(l=>({...l,status:this.linkStatus(l,s.ref)}))}
 linkStatus(link,ref='worktree'){try{return this.inspectLink(link,ref,false).status}catch(e){return e.code==='UNSAFE_PATH'?'blocked':'unverified'}}
 inspectLink(link,ref='worktree',content=true){
  let data;
  try{data=ref==='worktree'?boundedRead(this.resolved(link.path,{source:true}),MAX_SOURCE):this.blob(link.path,this.commit(ref),MAX_SOURCE)}catch(e){if(e.code==='UNSAFE_PATH')throw e;return {link,status:'unverified',reason:'ファイルが存在しない、読めない、またはサイズ上限'}}
  let text;try{text=decode(data)}catch{return {link,status:'unverified',reason:'UTF-8テキストではありません'}}
  const hash=sha(data),lines=text.split(/\r?\n/);if(lines.at(-1)==='')lines.pop();
  const status=!link.sha256?'unverified':hash!==link.sha256?'changed':link.span&&link.span.endLine>lines.length?'unverified':'matched';
  const result={link,status,actualSha256:hash,totalLines:lines.length};
  if(content){const from=status==='matched'&&link.span?Math.max(1,link.span.startLine-3):1;const end=status==='matched'&&link.span?Math.min(lines.length,link.span.endLine+3,from+249):Math.min(lines.length,250);
   result.startLine=from;result.endLine=end;result.text=lines.slice(from-1,end).join('\n');result.highlight=status==='matched'?link.span||null:null;result.truncated=end<lines.length||from>1}
  return result
 }
 content(id,ref='worktree'){const s=this.load(ref);const link=(s.graph.links||[]).find(l=>l.id===id);if(!link)fail('登録されたリンクがありません','NOT_FOUND',404);return this.inspectLink(link,s.ref,true)}
 validation(ref='worktree'){const s=this.load(ref);const g=s.graph,ruleResults=rules(g),linkResults=(g.links||[]).map(l=>({id:l.id,status:this.linkStatus(l,s.ref)}));return {baseSha256:s.baseSha256,structure:'pass',rules:ruleResults,links:linkResults,valid:!ruleResults.some(r=>r.state==='fail'),diagnostics:linkResults.filter(x=>x.status!=='matched').map(x=>({severity:'warning',code:'LINK_'+x.status.toUpperCase(),elementId:x.id,message:'ソース参照 '+x.status}))}}
}
export function readPatch(file){return parse(boundedRead(path.resolve(file),MAX_PATCH))}
export function config(args){const opts={root:DEMO_ROOT,file:'graphs/design.graph.json',allowWrite:false};for(let i=0;i<args.length;i++){const a=args[i];if(a==='--root'){if(!args[i+1])fail('rootが必要です');opts.root=args[++i]}else if(a==='--file'){if(!args[i+1])fail('fileが必要です');opts.file=args[++i]}else if(a==='--write')opts.allowWrite=true;else if(a==='--port'){opts.port=Number(args[++i]);if(!Number.isInteger(opts.port)||opts.port<0||opts.port>65535)fail('ポートが不正です')}else fail('不明な引数: '+a)}return opts}
