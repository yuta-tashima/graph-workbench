// Produces private, read-only Graph Workbench JSON from an already prepared CKO packet.
// No execution or approval, no implicit CKO/archive read, no automatic file writes.
import fs from 'node:fs';import {projectCkoPlan} from '../src/cko-plan.mjs';import {canonical} from '../src/core.mjs';
const LIMIT=2*1024*1024;
async function read(file){
 if(file==='-'){const chunks=[];let n=0;for await(const b of process.stdin){n+=b.length;if(n>LIMIT)throw Error('input too large');chunks.push(b)}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))}
 const fd=fs.openSync(file,'r');try{const s=fs.fstatSync(fd);if(!s.isFile()||s.size>LIMIT)throw Error('input not a bounded regular file');const b=fs.readFileSync(fd);if(b.length>LIMIT)throw Error('input too large');return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b))}finally{fs.closeSync(fd)}
}
try{
 const args=process.argv.slice(2),o={includeText:false};for(let i=0;i<args.length;i++){const k=args[i];if(k==='--help'){console.log('node scripts/cko-plan.mjs --plan FILE|- [--receipt FILE] [--include-text]');process.exit(0)}if(k==='--include-text'){o.includeText=true;continue}if(!['--plan','--receipt'].includes(k)||!args[i+1]||args[i+1].startsWith('--'))throw Error('invalid option');o[k.slice(2)]=args[++i]}
 if(!o.plan||o.receipt==='-')throw Error('plan required; receipt must be a separate file');
 const plan=await read(o.plan),receipt=o.receipt?await read(o.receipt):null;
 process.stdout.write(canonical(projectCkoPlan(plan,{receipt,includeText:o.includeText})));
}catch(e){console.error(JSON.stringify({ok:false,error:{code:e.code||'CKO_PLAN_INPUT',message:e.code?e.message:'CKO計画入力を確認してください'}}));process.exitCode=1}
