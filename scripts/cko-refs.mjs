// stdin/file adapter for a previously selected CKO knowledge:query --json bundle.
// No user data is fetched automatically, no files are written by this command.
import fs from 'node:fs';
import path from 'node:path';
import {ProjectStore} from '../src/store.mjs';
import {selectCkoReferences} from '../src/cko-refs.mjs';
const LIMIT=2*1024*1024;
async function readBundle(file){
 if(file==='-'){
  let size=0;const parts=[];for await(const chunk of process.stdin){size+=chunk.length;if(size>LIMIT)throw Error('bundle too large');parts.push(chunk)}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts)));
 }
 const fd=fs.openSync(path.resolve(file),'r');try{const st=fs.fstatSync(fd);if(!st.isFile()||st.size>LIMIT)throw Error('bundle file invalid or too large');const raw=fs.readFileSync(fd);if(raw.length>LIMIT)throw Error('bundle too large');return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}finally{fs.closeSync(fd)}
}
try{
 const o={citations:[],file:'graphs/design.graph.json'},aliases={'--root':'root','--file':'file','--node':'node','--bundle':'bundle'};
 const argv=process.argv.slice(2);
 for(let i=0;i<argv.length;i++){
  const a=argv[i];if(a==='--help'){console.log('node scripts/cko-refs.mjs --root PROJECT [--file REL] --node NODE --bundle FILE|- --citation ID [--citation ID]');process.exit(0)}
  const v=argv[++i];if(!v||v.startsWith('--'))throw Error('missing value');
  if(a==='--citation')o.citations.push(v);else if(aliases[a])o[aliases[a]]=v;else throw Error('unknown option');
 }
 if(!o.root||!o.node||!o.bundle)throw Error('root, node, bundle are required');
 const snapshot=new ProjectStore({root:o.root,file:o.file}).load(),bundle=await readBundle(o.bundle);
 const result=selectCkoReferences(snapshot,bundle,o.node,o.citations);
 console.log(JSON.stringify({ok:true,result},null,2));
}catch(e){console.error(JSON.stringify({ok:false,error:{code:e.code||'CKO_REFERENCE_INPUT',message:e.code?e.message:'CKO参照の入力を確認してください'}}));process.exitCode=1}
