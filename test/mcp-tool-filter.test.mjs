import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {DEMO_ROOT,ProjectStore} from '../src/store.mjs';
const mcp=fileURLToPath(new URL('../src/mcp.mjs',import.meta.url));
const rpc=(id,method,params={})=>({jsonrpc:'2.0',id,method,params});
const legacy=[rpc(1,'initialize',{protocolVersion:'2025-11-25'}),{jsonrpc:'2.0',method:'notifications/initialized'}];
const meta={'io.modelcontextprotocol/protocolVersion':'2026-07-28'};
function run(root,args,requests){return spawnSync(process.execPath,[mcp,'--root',root,...args],{encoding:'utf8',input:requests.map(x=>JSON.stringify(x)).join('\n')+'\n',timeout:10000})}
function rows(p){assert.equal(p.status,0,p.stderr);return p.stdout.trim().split('\n').map(JSON.parse)}
function temp(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'gw-tools-'));fs.cpSync(DEMO_ROOT,root,{recursive:true});t.after(()=>fs.rmSync(root,{force:true,recursive:true}));return root}
test('MCP default preserved, narrow list invokes only selected read tools (legacy and modern)',t=>{
 const root=temp(t),before=new ProjectStore({root}).load().baseSha256;
 const full=rows(run(root,[],[...legacy,rpc(2,'tools/list')]))[1].result.tools;assert.equal(full.length,18);
 const req=[...legacy,rpc(2,'tools/list'),rpc(3,'tools/call',{name:'graph_node',arguments:{id:'n-create'}}),rpc(4,'tools/call',{name:'graph_get',arguments:{}})];
 const r=rows(run(root,['--tools','graph_node'],req));
 assert.deepEqual(r[1].result.tools.map(x=>x.name),['graph_node']);assert.equal(JSON.parse(r[2].result.content[0].text).element.id,'n-create');assert.equal(r[3].error.code,-32602);
 const modern=rows(run(root,['--tools','graph_scope'],[rpc(1,'server/discover',{_meta:meta}),rpc(2,'tools/list',{_meta:meta}),rpc(3,'tools/call',{_meta:meta,name:'graph_node',arguments:{id:'n-create'}})]));
 assert.deepEqual(modern[1].result.tools.map(x=>x.name),['graph_scope']);assert.equal(modern[2].error.code,-32602);
 assert.equal(new ProjectStore({root}).load().baseSha256,before);
});
test('invalid or unavailable tool names fail closed at startup',t=>{
 const root=temp(t);
 for(const args of [['--tools'],['--tools',''],['--tools','unknown'],['--tools','graph_node,graph_node'],['--tools','graph_node,'],['--tools','graph_node','--tools','graph_scope'],['--tools','graph_patch_apply'],['--tools','graph_analyze_apply']]){
  const p=run(root,args,[...legacy,rpc(2,'tools/list')]);assert.equal(p.status,1,args.join(' '));assert.equal(p.stdout,'');assert.match(p.stderr,/--tools/)
 }
});
test('write switch still required, and explicit allowlist cannot expose unselected write tool',t=>{
 const root=temp(t),store=new ProjectStore({root}),before=store.load().baseSha256,patch=JSON.parse(fs.readFileSync(path.join(root,'graphs/proposed.patch.json'),'utf8'));
 const req=[...legacy,rpc(2,'tools/list'),rpc(3,'tools/call',{name:'graph_patch_apply',arguments:patch})];
 const denied=rows(run(root,['--write','--tools','graph_patch_preview'],req));assert.deepEqual(denied[1].result.tools.map(x=>x.name),['graph_patch_preview']);assert.equal(denied[2].error.code,-32602);assert.equal(store.load().baseSha256,before);
 const allow=rows(run(root,['--write','--tools','graph_patch_apply'],req));assert.equal(allow[1].result.tools[0].annotations.readOnlyHint,false);assert.equal(allow[2].result.isError,false);assert.notEqual(store.load().baseSha256,before)
});
