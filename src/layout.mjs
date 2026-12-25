import {spawnSync} from 'node:child_process';
import {GraphError} from './core.mjs';
export function dotLayout(view){
 if(!view||!Array.isArray(view.nodes)||!Array.isArray(view.edges)||view.nodes.length>150||view.edges.length>350)throw new GraphError('配置の規模上限 (150頂点/350辺)','LAYOUT_LIMIT',413);
 const ids=new Map();view.nodes.forEach((n,i)=>{if(typeof n.id!=='string'||n.id.length>400||ids.has(n.id))throw new GraphError('配置頂点IDが不正');ids.set(n.id,'n'+i)});
 const edgeIds=new Set();for(const e of view.edges){if(typeof e.id!=='string'||e.id.length>1000||edgeIds.has(e.id)||!ids.has(e.source)||!ids.has(e.target))throw new GraphError('配置辺が不正');edgeIds.add(e.id)}
 if(!view.nodes.length)return {engine:'dot',width:640,height:420,nodes:[],edges:[]};
 const dot='digraph G { graph [rankdir=LR, nodesep=0.65, ranksep=0.95, margin=0]; node [shape=box, fixedsize=true, width=2.6, height=0.84, label=""]; '+[...ids.values()].map(x=>x+';').join(' ')+view.edges.map((e,i)=>ids.get(e.source)+' -> '+ids.get(e.target)+' [label="e'+i+'", fontsize=8];').join(' ')+' }';
 const r=spawnSync('dot',['-Tplain'],{input:dot,encoding:'utf8',maxBuffer:2*1024*1024,timeout:1500,shell:false,windowsHide:true});if(r.error||r.status!==0)return {engine:'fallback',reason:'Graphvizが利用できないか配置に失敗しました'};
 const lines=r.stdout.trim().split(/\r?\n/).map(l=>l.trim().split(/\s+/)),header=lines.find(l=>l[0]==='graph');if(!header)return {engine:'fallback',reason:'Graphviz出力形式'};
 const W=Number(header[2])*96,H=Number(header[3])*96,margin=44,px=x=>Number(x)*96+margin,py=y=>H-Number(y)*96+margin;
 const nodes=[],edges=[];for(const l of lines){if(l[0]==='node'){const index=Number(l[1].slice(1));if(!view.nodes[index])continue;nodes.push({id:view.nodes[index].id,x:px(l[2]),y:py(l[3]),w:Number(l[4])*96,h:Number(l[5])*96})}else if(l[0]==='edge'){const count=Number(l[3]),tail=4+2*count,label=l[tail];if(!/^e\d+$/.test(label))continue;const e=view.edges[Number(label.slice(1))];if(!e)continue;const points=[];for(let i=0;i<count;i++)points.push([px(l[4+2*i]),py(l[5+2*i])]);edges.push({id:e.id,points,lx:px(l[tail+1]),ly:py(l[tail+2])})}}
 if(nodes.length!==view.nodes.length||edges.length!==view.edges.length||![W,H,...nodes.flatMap(n=>[n.x,n.y,n.w,n.h]),...edges.flatMap(e=>[e.lx,e.ly,...e.points.flat()])].every(Number.isFinite))return {engine:'fallback',reason:'配置結果を読み取れません'};
 return {engine:'dot',width:Math.max(400,W+margin*2),height:Math.max(260,H+margin*2),nodes,edges}
}
