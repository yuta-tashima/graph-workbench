import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {openViewer} from './helpers/viewer-dom.mjs';
const plan=JSON.parse(fs.readFileSync(new URL('../examples/cko-plan-fixture/graphs/design.graph.json',import.meta.url),'utf8')),file=new URL('../public/CKO-Plan-Sample.html',import.meta.url);
test('real-harness synthetic sample in the existing offline viewer: task hierarchy, method order, result comparison',async()=>{
 const {ids,modes,svg,node}=openViewer(fs.readFileSync(file,'utf8'));
 assert.match(ids.get('title').textContent,/CKO計画/);assert.equal(svg.querySelectorAll('[data-node]').length,4);
 const repair=plan.nodes.find(n=>n.attrs?.ckoTaskId==='repair');assert.ok(repair);node(repair.id).click();assert.equal(plan.nodes.filter(n=>n.parentId===repair.id).length,2);for(const n of plan.nodes.filter(n=>n.parentId===repair.id))assert.ok(node(n.id));
 await ids.get('comparison').click();modes[1].click();assert.match(ids.get('title').textContent,/実行結果報告/);assert.ok(svg.textContent.includes('local-proposal'));assert.ok(svg.textContent.includes('rule-fallback'));ids.get('back').click();assert.ok(svg.textContent.includes('受理'));modes[0].click();assert.ok(!svg.textContent.includes('受理（報告）'));
});
