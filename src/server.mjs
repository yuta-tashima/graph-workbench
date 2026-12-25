import {createTask,checkTask,impactCurrent,impactGit,impactPatch} from './planning.mjs';
import {previewAnalysis,applyAnalysis,loadObserved,observedStore,compareImplementation} from './observation.mjs';
import http from 'node:http';import fs from 'node:fs';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';import {ProjectStore,config} from './store.mjs';import {GraphError,obj} from './core.mjs';import {dotLayout} from './layout.mjs';
const uiFile=fileURLToPath(new URL('../public/GraphWorkbench.html',import.meta.url));
const token=()=>crypto.randomBytes(24).toString('hex'),equal=(a,b)=>{const x=Buffer.from(a||''),y=Buffer.from(b||'');return x.length===y.length&&crypto.timingSafeEqual(x,y)};
function send(res,status,body){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(JSON.stringify(body))}
function failure(res,e){const status=e instanceof GraphError?e.status:500;send(res,status,{ok:false,error:{code:e.code||'INTERNAL',message:status===500?'内部処理エラー':e.message,diagnostics:e.diagnostics||[]}})}
async function body(req){if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new GraphError('application/json が必要','MEDIA_TYPE',415);let size=0,parts=[];for await(const ch of req){size+=ch.length;if(size>2*1024*1024)throw new GraphError('要求サイズ上限','SIZE_LIMIT',413);parts.push(ch)}try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)))}catch{throw new GraphError('不正JSON')}}
async function requestObject(req){const p=await body(req);if(!obj(p))throw new GraphError('JSONオブジェクトが必要です');return p}
export function createServer(opts={}){
 const readToken=opts.readToken||token(),writeToken=opts.writeToken||token();if(readToken===writeToken)throw Error('read/write tokens must differ');
 const store=new ProjectStore(opts);
 const server=http.createServer(async(req,res)=>{
  try{
   const expected='127.0.0.1:'+server.address().port,alt='localhost:'+server.address().port,host=req.headers.host;if(host!==expected&&host!==alt)throw new GraphError('許可されていないHost','FORBIDDEN',403);
   if(req.headers.origin&&req.headers.origin!=='http://'+host||req.headers['sec-fetch-site']==='cross-site')throw new GraphError('クロスオリジンアクセスを拒否','FORBIDDEN',403);
   const url=new URL(req.url,'http://'+host),route=url.pathname,method=req.method,ref=url.searchParams.get('ref')||'worktree';
   if(method==='GET'&&route==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",'Referrer-Policy':'no-referrer'});return res.end(fs.readFileSync(uiFile))}
   const auth=req.headers.authorization||'',w=equal(auth,'Bearer '+writeToken),r=w||equal(auth,'Bearer '+readToken);
   if(!r)throw new GraphError('認証トークンが必要','UNAUTHORIZED',401);
   let result;
   if(method==='GET'&&route==='/v1/graph')result=store.load(ref);
   else if(method==='POST'&&route==='/v1/tasks/create')result=createTask(store,await requestObject(req));
   else if(method==='POST'&&route==='/v1/tasks/check')result=checkTask(store,await requestObject(req));
   else if(method==='POST'&&route==='/v1/impact')result=impactCurrent(store,await requestObject(req));
   else if(method==='GET'&&route==='/v1/impact/git')result=impactGit(store,{from:url.searchParams.get('from')||'HEAD',to:url.searchParams.get('to')||'worktree',depth:Number(url.searchParams.get('depth')??3)});
   else if(method==='POST'&&route==='/v1/impact/patch')result=impactPatch(store,await requestObject(req));
   else if(method==='GET'&&route==='/v1/observed')result=loadObserved(store);
   else if(method==='GET'&&route==='/v1/implementation/compare')result=compareImplementation(store);
   else if(method==='GET'&&route==='/v1/observed/validation'){loadObserved(store);result=observedStore(store).validation()}
   else if(method==='GET'&&/^\/v1\/observed\/links\/[a-z][a-z0-9._-]{0,95}\/content$/.test(route)){loadObserved(store);result=observedStore(store).content(route.split('/')[4])}
   else if(method==='POST'&&route==='/v1/analysis/preview')result=previewAnalysis(store,await body(req));
   else if(method==='POST'&&route==='/v1/analysis/apply'){if(!w||!store.allowWrite)throw new GraphError('書込み権限が必要','FORBIDDEN',403);result=applyAnalysis(store,await body(req))}
   else if(method==='GET'&&route==='/v1/validation')result=store.validation(ref);
   else if(method==='GET'&&route==='/v1/diff')result=store.diff(url.searchParams.get('from')||'HEAD',url.searchParams.get('to')||'worktree');
   else if(method==='GET'&&(route==='/v1/scopes'||/^\/v1\/scopes\/[a-z][a-z0-9._-]{0,95}$/.test(route))){const id=route==='/v1/scopes'?null:route.split('/').at(-1);result=store.scope(id,ref,url.searchParams.has('kind')?url.searchParams.getAll('kind'):null)}
   else if(method==='GET'&&/^\/v1\/(nodes|edges)\/[a-z][a-z0-9._-]{0,95}(?:\/(neighbors|links))?$/.test(route)){
    const [, ,type,id,action]=route.split('/'),kind=type==='nodes'?'node':'edge';
    if(action==='neighbors'&&kind==='node')result=store.neighbors(id,{direction:url.searchParams.get('direction')||'both',depth:Number(url.searchParams.get('depth')??2),limit:Number(url.searchParams.get('limit')??500),kinds:url.searchParams.has('kind')?url.searchParams.getAll('kind'):null},ref);
    else if(action==='links')result=store.linkList(id,kind,ref);else if(!action)result=store.getNode(id,kind,ref);else throw new GraphError('ルートなし','NOT_FOUND',404)
   }
   else if(method==='GET'&&/^\/v1\/links\/[a-z][a-z0-9._-]{0,95}\/content$/.test(route))result=store.content(route.split('/')[3],ref);
   else if(method==='POST'&&route==='/v1/layout')result=dotLayout(await body(req));
   else if(method==='POST'&&route==='/v1/patch/preview')result=store.preview(await body(req));
   else if(method==='POST'&&route==='/v1/patch/apply'){if(!w||!store.allowWrite)throw new GraphError('書込み権限が必要','FORBIDDEN',403);result=store.apply(await body(req))}
   else throw new GraphError('ルートなし','NOT_FOUND',404);
   send(res,200,{ok:true,result})
  }catch(e){if(!res.headersSent)failure(res,e);else res.end()}
 });return {server,readToken,writeToken,store}
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 try{const opts=config(process.argv.slice(2));if(opts.allowWrite&&!process.argv.includes('--root'))throw Error('書込み許可には明示的な --root が必要');const {server,readToken,writeToken}=createServer({...opts,readToken:process.env.GW_READ_TOKEN,writeToken:process.env.GW_WRITE_TOKEN});server.listen(opts.port??8787,'127.0.0.1',()=>{console.log('Graph Workbench: http://127.0.0.1:'+server.address().port);console.log('Read token: '+readToken);if(opts.allowWrite)console.log('Write token: '+writeToken);console.log('トークンは非公開にしてください。書込み: '+(opts.allowWrite?'許可':'禁止'))})}catch(e){console.error(e.message);process.exitCode=1}
}
