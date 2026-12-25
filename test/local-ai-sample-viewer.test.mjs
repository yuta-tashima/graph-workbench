import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {openViewer} from './helpers/viewer-dom.mjs';
test('offline result sample shows actual model proposal, before/after and matching source',async()=>{
 const v=openViewer(fs.readFileSync(new URL('../public/LocalAI-Cycle.html',import.meta.url),'utf8'));
 await new Promise(r=>setTimeout(r,30));assert.ok(v.node('n-order-notify'));
 v.modes[0].click();assert.equal(v.node('n-order-notify'),undefined);
 v.modes[1].click();assert.ok(v.node('n-order-notify'));v.node('n-order-notify').click();
 await new Promise(r=>setTimeout(r,30));assert.match(v.ids.get('side').textContent,/notifyCustomer/);assert.match(v.ids.get('side').textContent,/参照状態：一致/);
});
