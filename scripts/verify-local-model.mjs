// Opt-in local-only smoke test. Never uses user project data, a remote provider, or model download.
// The model selects the tool. The host accepts exactly the intended read-only call.
import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {ProjectStore,DEMO_ROOT} from '../src/store.mjs';
const cli=fileURLToPath(new URL('../src/mcp.mjs',import.meta.url)),model=process.argv[3];
if(process.argv.length!==4||process.argv[2]!=='--model'||!model||!/^[a-z0-9][a-z0-9_.:-]{0,80}$/i.test(model)||/cloud/i.test(model))throw Error('Explicit installed local model required: --model NAME:TAG (no cloud)');
const origin='http://127.0.0.1:11434',request=async (route,body,ms=5000)=>{
 const r=await fetch(origin+route,{redirect:'error',signal:AbortSignal.timeout(ms),...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 if(!r.ok)throw Error('Local model HTTP '+r.status);return r.json()
};
const available=(await request('/api/tags')).models||[];
assert.ok(available.some(m=>m.name===model||m.model===model),'Model must already be installed');
const active=(await request('/api/ps')).models||[];assert.equal(active.length,0,'Another model is resident; do not disturb it');
const store=new ProjectStore({root:DEMO_ROOT}),before=store.load().baseSha256;
const rpc=(id,method,params={})=>({jsonrpc:'2.0',id,method,params});
const init=[rpc(1,'initialize',{protocolVersion:'2025-11-25'}),{jsonrpc:'2.0',method:'notifications/initialized'}];
function mcp(req){
 const p=spawnSync(process.execPath,[cli,'--root',DEMO_ROOT,'--tools','graph_node'],{encoding:'utf8',timeout:10000,input:[...init,req].map(q=>JSON.stringify(q)).join('\n')+'\n'});
 assert.equal(p.status,0,p.stderr);const res=JSON.parse(p.stdout.trim().split('\n').at(-1));assert.ok(!res.error,JSON.stringify(res.error));return res.result
}
try{
 const ts=mcp(rpc(2,'tools/list')).tools;assert.equal(ts.length,1);assert.equal(ts[0].name,'graph_node');assert.equal(ts[0].annotations.readOnlyHint,true);
 const tools=ts.map(t=>({type:'function',function:{name:t.name,description:t.description,parameters:t.inputSchema}}));
 const r=await request('/api/chat',{model,stream:false,think:false,keep_alive:0,options:{num_ctx:4096,num_predict:128,temperature:0},messages:[{role:'user',content:'Call graph_node exactly once with id n-create and kind node. Use the tool; do not answer from memory.'}],tools},60000);
 const calls=r.message?.tool_calls||[];
 assert.equal(calls.length,1,'Model did not emit exactly one tool call');
 const f=calls[0].function;assert.equal(f.name,'graph_node');assert.equal(f.arguments?.id,'n-create');
 assert.ok(f.arguments?.kind===undefined||f.arguments.kind==='node');assert.ok(Object.keys(f.arguments).every(k=>['id','kind'].includes(k)),'unexpected argument');
 const result=mcp(rpc(3,'tools/call',{name:f.name,arguments:f.arguments}));assert.equal(result.isError,false);
 const node=JSON.parse(result.content[0].text);assert.equal(node.element.id,'n-create');assert.equal(node.element.label,'注文受付');
 console.log(JSON.stringify({model,toolsExposed:ts.length,modelToolCalls:calls.length,toolExecuted:f.name,nodeId:node.element.id,label:node.element.label,promptTokens:r.prompt_eval_count??null,outputTokens:r.eval_count??null,graphUnchanged:store.load().baseSha256===before},null,2))
}finally{assert.equal(store.load().baseSha256,before,'Fixture graph changed')}
