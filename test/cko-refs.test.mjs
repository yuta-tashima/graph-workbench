import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import test from 'node:test';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {ProjectStore,DEMO_ROOT} from '../src/store.mjs';import {selectCkoReferences} from '../src/cko-refs.mjs';
const bundle={query:'PRIVATE QUERY',mode:'trusted',results:[{result_id:'result-fixture-1',text:'PRIVATE CONVERSATION',citation_ids:['cite-fixture-a','cite-fixture-b']},{result_id:'result-fixture-2',text:'PRIVATE SECOND',citation_ids:['cite-fixture-a']}],citations:[{citation_id:'cite-fixture-a',archive_locator:'private/secret.md',anchor:{kind:'message',value:'PRIVATE ANCHOR'}},{citation_id:'cite-fixture-b',archive_locator:'private/other.md',anchor:{kind:'message',value:'PRIVATE ANCHOR'}}],decision_history:{evidence:[{excerpt:'PRIVATE EXCERPT'}]}};
test('CKO evidence selects exact citation IDs, retains no private content or locator, leaves graph unchanged',()=>{
 const store=new ProjectStore({root:DEMO_ROOT}),s=store.load(),r=selectCkoReferences(s,bundle,'n-create',['cite-fixture-a']);
 assert.deepEqual(r.references,[{citationId:'cite-fixture-a',resultIds:['result-fixture-1','result-fixture-2']}]);
 assert.equal(r.visibility,'private');assert.equal(r.designBaseSha256,s.baseSha256);
 assert.ok(!JSON.stringify(r).includes('PRIVATE'));assert.ok(!JSON.stringify(r).includes('private/'));assert.equal(store.load().baseSha256,s.baseSha256);
});
test('CKO bridge rejects unknown citations, duplicate IDs, invalid vertex and malformed input',()=>{
 const s=new ProjectStore({root:DEMO_ROOT}).load();
 for(const args of [[bundle,'bad-node',['cite-fixture-a']],[bundle,'n-create',['missing']],[bundle,'n-create',['cite-fixture-a','cite-fixture-a']],[{...bundle,citations:[...bundle.citations,bundle.citations[0]]},'n-create',['cite-fixture-a']],[{},'n-create',['cite-fixture-a']]])assert.throws(()=>selectCkoReferences(s,...args),{code:'CKO_REFERENCE_INPUT'});
});
test('CKO CLI reads JSON from stdin without echoing bundle or updating graph',()=>{
 const cli=fileURLToPath(new URL('../scripts/cko-refs.mjs',import.meta.url)),s=new ProjectStore({root:DEMO_ROOT}).load();
 const result=spawnSync(process.execPath,[cli,'--root',DEMO_ROOT,'--node','n-create','--bundle','-','--citation','cite-fixture-b'],{input:JSON.stringify(bundle),encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).result.references[0].citationId,'cite-fixture-b');assert.ok(!result.stdout.includes('PRIVATE'));assert.equal(new ProjectStore({root:DEMO_ROOT}).load().baseSha256,s.baseSha256);
 const bad=spawnSync(process.execPath,[cli,'--root',DEMO_ROOT,'--node','n-create','--bundle','-','--citation','missing'],{input:JSON.stringify(bundle),encoding:'utf8'});assert.equal(bad.status,1);assert.ok(!bad.stderr.includes('PRIVATE'));
});

test('private CKO folder is blocked from graph source reads and Git comparison',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'gw-cko-private-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.cpSync(DEMO_ROOT,root,{recursive:true});
 fs.mkdirSync(path.join(root,'.graph-private'));fs.writeFileSync(path.join(root,'.graph-private','refs.json'),'PRIVATE METADATA');
 const s=new ProjectStore({root});assert.throws(()=>s.inspectLink({path:'.graph-private/refs.json'}),{code:'UNSAFE_PATH'});
 assert.throws(()=>new ProjectStore({root,file:'.graph-private/refs.json'}),/グラフ|パス/);
});
