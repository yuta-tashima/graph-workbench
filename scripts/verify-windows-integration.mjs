// Live browser + independent MCP SDK client smoke test (no AI model calls).
// Install playwright-core and @modelcontextprotocol/sdk in a separate local client directory.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {fileURLToPath,pathToFileURL} from 'node:url';import {createServer} from '../src/server.mjs';import {DEMO_ROOT} from '../src/store.mjs';
const self=fileURLToPath(new URL('../',import.meta.url)),idx=process.argv.indexOf('--client-dir'),clientDir=path.resolve(idx<0?self:process.argv[idx+1]),req=createRequire(path.join(clientDir,'package.json'));
const {chromium}=req('playwright-core'),{Client}=req('@modelcontextprotocol/sdk/client/index.js'),{StdioClientTransport}=req('@modelcontextprotocol/sdk/client/stdio.js');
const installed=['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe','C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find(p=>fs.existsSync(p));
const executable=process.env.GW_BROWSER||installed;const logs={browser:null,mcp:null};
const {server,readToken}=createServer({root:DEMO_ROOT});await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser,client;
try{
 browser=await chromium.launch({headless:true,...(executable?{executablePath:executable}:{})});
 const page=await browser.newPage({viewport:{width:1366,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.locator('#token').fill(readToken);await page.locator('#connect').click();
 await page.locator('[data-node="n-order"]').waitFor({timeout:15000});
 assert.ok(await page.locator('#inspector').isHidden());assert.equal(await page.locator('#task,#impact,#validate,#search').count(),0);
 await page.locator('[data-node="n-order"]').click();assert.ok(await page.locator('#inspector').isHidden());
 await page.locator('[data-node="n-create"]').click();await page.getByText('参照状態：一致',{exact:true}).waitFor();assert.match(await page.locator('#side').textContent(),/function createOrder/);
 await page.locator('#closeSide').click();assert.ok(await page.locator('#inspector').isHidden());
 const scale=await page.locator('#scale').textContent();await page.locator('#plus').click();assert.notEqual(await page.locator('#scale').textContent(),scale);
 await page.locator('#observedView').click();await page.getByText('静的解析結果（実行時の呼出し・順序は未確定）',{exact:true}).waitFor();
 assert.equal(errors.length,0,errors.join('; '));
 const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});mobile.on('pageerror',e=>errors.push(e.message));
 await mobile.goto(pathToFileURL(path.join(self,'public/GraphWorkbench.html')).href);
 await mobile.locator('[data-node="n-order"]').waitFor();await mobile.locator('[data-node="n-order"]').click();
 await mobile.locator('[data-node="n-create"]').click();await mobile.getByText('参照状態：一致',{exact:true}).waitFor();await mobile.locator('#closeSide').click();
 await mobile.locator('#comparison').click();await mobile.locator('[data-node="n-audit"]').waitFor();await mobile.locator('[data-mode="before"]').click();assert.equal(await mobile.locator('[data-node="n-audit"]').count(),0);
 await mobile.locator('[data-mode="after"]').click();assert.equal(await mobile.locator('[data-node="n-audit"]').count(),1);
 const width=await mobile.evaluate(()=>({body:document.documentElement.scrollWidth,viewport:innerWidth}));assert.ok(width.body<=width.viewport+1,JSON.stringify(width));
 const cko=JSON.parse(fs.readFileSync(path.join(self,'examples/cko-plan-fixture/graphs/design.graph.json'),'utf8'));
 const repair=cko.nodes.find(n=>n.attrs?.ckoTaskId==='repair');
 await mobile.goto(pathToFileURL(path.join(self,'public/CKO-Plan-Sample.html')).href);
 await mobile.locator('[data-node="'+repair.id+'"]').waitFor();assert.equal(await mobile.locator('[data-node]').count(),4);
 await mobile.locator('[data-node="'+repair.id+'"]').click();
 const methods=cko.nodes.filter(n=>n.parentId===repair.id);assert.equal(methods.length,2);
 for(const method of methods)await mobile.locator('[data-node="'+method.id+'"]').waitFor();
 await mobile.locator('#comparison').click();await mobile.locator('[data-mode="after"]').click();
 assert.match(await mobile.locator('#title').textContent(),/実行結果報告/);
 await mobile.locator('#back').click();assert.match(await mobile.locator('#svg').textContent(),/受理/);
 await mobile.locator('[data-mode="before"]').click();assert.doesNotMatch(await mobile.locator('#svg').textContent(),/受理（報告）/);
 assert.equal(errors.length,0,errors.join('; '));
 logs.browser={engine:executable?.includes('Edge')?'Edge':executable?.includes('Chrome')?'Chrome':'Chromium',desktop:'pass',mobile:'pass',pageErrors:errors.length,hierarchy:'pass',source:'pass',comparison:'pass',ckoSample:'pass',zoom:'pass'};
 const transport=new StdioClientTransport({command:process.execPath,args:[path.join(self,'src/mcp.mjs'),'--root',DEMO_ROOT],stderr:'pipe'});
 client=new Client({name:'graph-workbench-integration',version:'1.0.0'});await client.connect(transport);
 const list=await client.listTools();assert.ok(list.tools.some(t=>t.name==='graph_task_create'));assert.ok(!list.tools.some(t=>t.name==='graph_patch_apply'));
 const invoke=async(name,args)=>{const x=await client.callTool({name,arguments:args});assert.ok(!x.isError,JSON.stringify(x));return JSON.parse(x.content.find(c=>c.type==='text').text)};
 const task=await invoke('graph_task_create',{nodeIds:['n-create'],goal:'MCP integration'});const report=await invoke('graph_task_check',{task});assert.equal(report.status,'review-required');assert.equal(report.blockers.length,0);
 const impact=await invoke('graph_impact',{nodeIds:['n-check']});assert.ok(impact.nodes.some(n=>n.id==='n-create'));
 logs.mcp={sdk:'independent MCP SDK',tools:list.tools.length,taskCreate:'pass',taskCheck:report.status,impact:'pass',writeToolsExposed:false};
 console.log(JSON.stringify(logs,null,2))
}finally{if(client)await client.close().catch(()=>{});if(browser)await browser.close();await new Promise(r=>server.close(r))}
