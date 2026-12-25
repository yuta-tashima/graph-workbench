// Explicit allow-list for a fresh public repository. Not a secret scanner.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url)),files=JSON.parse(fs.readFileSync(path.join(root,'PUBLIC-FILES.json'),'utf8'));
const forbidden=p=>p.split('/').some(s=>['.git','.graph-private','node_modules','runtime','.env','credentials.json','secrets.json'].includes(s.toLowerCase())||/^\.env\./i.test(s)||/\.(pem|key|pfx|p12|log)$/i.test(s));
if(!Array.isArray(files)||!files.length||new Set(files).size!==files.length)throw Error('manifest invalid');
for(const f of files){
 if(typeof f!=='string'||f.includes('\\')||path.isAbsolute(f)||f.split('/').some(s=>!s||s==='.'||s==='..')||forbidden(f))throw Error('unsafe manifest path');
 const target=path.join(root,...f.split('/'));if(!fs.lstatSync(target).isFile()||path.resolve(fs.realpathSync(target))!==path.resolve(target))throw Error('not a plain file: '+f);
}
if(process.argv.includes('--tracked')){
 const git=spawnSync('git',['-C',root,'ls-files','-z'],{encoding:'utf8',maxBuffer:2*1024*1024});if(git.status!==0)throw Error('git list failed');
 const tracked=git.stdout.split('\0').filter(Boolean),allowed=new Set(files),unlisted=tracked.filter(p=>!allowed.has(p)),missing=files.filter(p=>!tracked.includes(p));
 if(unlisted.length||missing.length)throw Error('reconcile manifest and tracked paths before publishing; unlisted='+unlisted.length+', missing='+missing.length);
}
console.log('public manifest OK: '+files.length+' explicitly listed files (not a content/secret scan)');
