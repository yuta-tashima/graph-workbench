// Execute the actual bundled scripts against a minimal DOM contract. This is not a browser/layout test.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import path from 'node:path';import {fileURLToPath} from 'node:url';
const file=fileURLToPath(new URL('../public/GraphWorkbench.html',import.meta.url)),html=fs.readFileSync(file,'utf8');
import {openViewer} from './helpers/viewer-dom.mjs';
const open=()=>openViewer(html);
test('minimal default viewer: hierarchy, automatic code reference, close and zoom',async()=>{
 const {ids,svg,node}=open();assert.equal(svg.querySelectorAll('[data-node]').length,4);assert.match(ids.get('title').textContent,/受注業務/);assert.equal(ids.get('inspector').hidden,true);
 for(const id of ['task','taskCheck','impact','validate','search','implementation','copyGraph'])assert.equal(ids.has(id),false,id);
 node('n-order').click();assert.ok(node('n-create'));assert.equal(ids.get('inspector').hidden,true);assert.match(ids.get('crumbs').textContent,/受注管理/);
 node('n-create').click();assert.equal(ids.get('inspector').hidden,false);assert.match(ids.get('side').textContent,/参照状態：一致/);assert.match(ids.get('side').textContent,/function createOrder/);
 await ids.get('side').querySelectorAll('.link')[0].click();assert.match(ids.get('side').textContent,/function createOrder/);
 ids.get('closeSide').click();assert.equal(ids.get('inspector').hidden,true);
 const scale=ids.get('scale').textContent;ids.get('plus').click();assert.notEqual(ids.get('scale').textContent,scale);
 node('n-stock').click();assert.ok(node('n-available'));ids.get('back').click();assert.ok(node('n-order'));
});
test('directed edge detail and offline comparison',async()=>{
 const {ids,modes,svg,node}=open();svg.querySelectorAll('[data-edge]')[0].click();assert.equal(ids.get('inspector').hidden,false);assert.match(ids.get('side').textContent,/始点へ/);
 await ids.get('comparison').click();assert.match(ids.get('footer').textContent,/頂点 \+1/);node('n-order').click();assert.ok(node('n-audit'));modes[0].click();assert.equal(node('n-audit'),undefined);modes[1].click();assert.ok(node('n-audit'));ids.get('closeCompare').click();assert.equal(node('n-audit'),undefined);
});
test('code observation retains hierarchy and read-only source preview',async()=>{
 const {ids,svg,ctx,node}=open();await ids.get('observedView').click();assert.match(ids.get('title').textContent,/観測グラフ/);assert.match(ids.get('footer').textContent,/静的解析/);
 const n=vm.runInContext('DEMO.observed.graph.nodes.find(n=>DEMO.observed.graph.links.some(l=>l.target.kind==="node"&&l.target.id===n.id&&l.role==="source") && !DEMO.observed.graph.nodes.some(c=>c.parentId===n.id))',ctx);
 assert.ok(n);const ancestors=vm.runInContext('DEMO.observed.graph.nodes',ctx);let path=[],parent=n.parentId;while(parent){path.unshift(parent);parent=ancestors.find(x=>x.id===parent)?.parentId}
 for(const id of path){assert.ok(node(id),id);node(id).click()}assert.ok(node(n.id));node(n.id).click();assert.equal(ids.get('inspector').hidden,false);assert.match(ids.get('side').textContent,/参照状態：一致/);
 await ids.get('designView').click();assert.match(ids.get('title').textContent,/受注業務/);assert.equal(ids.get('inspector').hidden,true)
});
