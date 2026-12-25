'use strict';
const $=id=>document.getElementById(id),NS='http://www.w3.org/2000/svg';
const offline=location.protocol==='file:'||!['127.0.0.1','localhost'].includes(location.hostname);
let auth='',live=null,observedLive=null,viewRole='design',base=null,head=null,comparisonOpen=false,mode='diff',scope=null,selected=null,viewState=null,zoom=1,renderSerial=0,roleSerial=0,fitting=true,fetching=false,sourceRequest=0;
const kinds={'dispatch-call':'仮想呼出し候補','construct':'コンストラクター','unresolved-call':'未解決呼出し',call:'呼び出し',transition:'遷移',event:'イベント',data:'データ',dependency:'依存'},kindLabel=k=>kinds[k]||k;
const typeNames={class:'クラス',business:'業務',module:'機能',function:'関数',activity:'作業',operation:'処理',state:'状態',resource:'資源'};
const layoutCache=new Map();
const colors={local:['#eef5f5','#77969b'],compound:['#e0f2e9','#4c987b'],external:['#edf0f7','#7889a6'],boundary:['#f9f2e3','#9c8050']};
const stateColor={added:'#21865e',removed:'#c24e4e',changed:'#b07b20'};
const create=(tag,cls,txt)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(txt!==undefined)el.textContent=txt;return el};
const S=(tag,attrs={},txt)=>{const el=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);if(txt!==undefined)el.textContent=txt;return el};
const button=(txt,fn,cls='')=>{const b=create('button',cls,txt);b.onclick=fn;return b};
function notice(msg,type=''){const n=$('notice');n.className='notice'+(type?' '+type:'');n.hidden=!msg;n.textContent=msg||''}
async function api(route,body){if(!auth)throw Error('読み取りトークンを入力してください');const r=await fetch(route,{headers:{Authorization:'Bearer '+auth,...(body?{'Content-Type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{})});const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error?.message||r.status);return j.result}
function snapshot(){return viewRole==='observed'?observedLive:comparisonOpen&&base&&head?(mode==='before'?base:head):live}
function graph(){return snapshot()?.graph}
function nodeBy(g,id){return g?.nodes.find(n=>n.id===id)}
function previous(){return comparisonOpen&&base&&head?base.graph:null}
function collectStatus(){return diff(base.graph,head.graph)}
function makeView(g){if(scope&&!nodeBy(g,scope))return {scope,breadcrumbs:[],nodes:[],edges:[],hiddenCount:0};return projection(g,scope,null)}
function mergeViews(a,b,d){
 const beforeNodes=new Map(a.nodes.map(n=>[n.id,n])),afterNodes=new Map(b.nodes.map(n=>[n.id,n]));
 const beforeEdges=new Map(a.edges.map(e=>[e.id,e])),afterEdges=new Map(b.edges.map(e=>[e.id,e]));
 const changedNodes=new Set(d.collections.nodes.changed.map(x=>x.id));const touched=new Set([...d.collections.nodes.added,...d.collections.nodes.removed,...changedNodes]);
 const touchedEdges=new Set([...d.collections.edges.added,...d.collections.edges.removed,...d.collections.edges.changed.map(x=>x.id)]);
 for(const g of [base.graph,head.graph]){
  for(const e of g.edges)if(touchedEdges.has(e.id)){touched.add(e.source.nodeId);touched.add(e.target.nodeId)}
  for(const k of ['ports','links','constraints']){const c=d.collections[k],ids=new Set([...c.added,...c.removed,...c.changed.map(x=>x.id)]);for(const x of g[k]||[])if(ids.has(x.id)){if(k==='ports')touched.add(x.nodeId);else if(x.target.kind==='node')touched.add(x.target.id);else{const e=g.edges.find(y=>y.id===x.target.id);if(e){touched.add(e.source.nodeId);touched.add(e.target.nodeId)}}}}
 }
 const ancestorTouched=new Set();for(const g of [base.graph,head.graph])for(const id of touched){let n=nodeBy(g,id);while(n){ancestorTouched.add(n.id);n=nodeBy(g,n.parentId)}}
 const nodes=[...new Set([...beforeNodes.keys(),...afterNodes.keys()])].map(id=>{const p=beforeNodes.get(id),q=afterNodes.get(id);return {...(q||p),change:!p?'added':!q?'removed':changedNodes.has(q.nodeId)||ancestorTouched.has(q.nodeId)||JSON.stringify(p)!==JSON.stringify(q)?'changed':null}});
 const edges=[...new Set([...beforeEdges.keys(),...afterEdges.keys()])].map(id=>{const p=beforeEdges.get(id),q=afterEdges.get(id);return {...(q||p),originalIds:[...new Set([...(p?.originalIds||[]),...(q?.originalIds||[])])],labels:[...new Set([...(p?.labels||[]),...(q?.labels||[])])],change:!p?'added':!q?'removed':JSON.stringify(p)!==JSON.stringify(q)||q.originalIds.some(x=>touchedEdges.has(x))?'changed':null}});
 return {...b,nodes,edges}
}
function fallback(v){
 const ids=v.nodes.map(n=>n.id),idsMap=new Map(ids.map((id,i)=>[id,i])),adj=ids.map(()=>[]);for(const e of v.edges)if(idsMap.has(e.source)&&idsMap.has(e.target))adj[idsMap.get(e.source)].push(idsMap.get(e.target));
 const reach=adj.map((_,i)=>{const s=new Set([i]),q=[i];for(let j=0;j<q.length;j++)for(const k of adj[q[j]])if(!s.has(k)){s.add(k);q.push(k)}return s});
 const comp=new Map(),components=[];for(let i=0;i<ids.length;i++){if(comp.has(i))continue;const group=[...reach[i]].filter(j=>reach[j].has(i));let c=components.length;components.push(group);for(const j of group)comp.set(j,c)}
 const edges=components.map(()=>new Set()),indeg=components.map(()=>0),ranks=components.map(()=>0);for(const e of v.edges){const a=comp.get(idsMap.get(e.source)),b=comp.get(idsMap.get(e.target));if(a!==b&&!edges[a].has(b)){edges[a].add(b);indeg[b]++}}
 const q=indeg.map((n,i)=>n===0?i:-1).filter(i=>i>=0);for(let i=0;i<q.length;i++)for(const j of edges[q[i]]){ranks[j]=Math.max(ranks[j],ranks[q[i]]+1);if(--indeg[j]===0)q.push(j)}
 const cols=new Map();ids.forEach((id,i)=>{const r=ranks[comp.get(i)];if(!cols.has(r))cols.set(r,[]);cols.get(r).push(id)});
 const maxRows=Math.max(1,...Array.from(cols.values(),a=>a.length)),nodes=[];for(const [c,row] of cols)row.forEach((id,i)=>nodes.push({id,x:170+c*340,y:85+(i+(maxRows-row.length)/2)*140,w:192,h:68}));
 const np=new Map(nodes.map(n=>[n.id,n])),es=[];const group=new Map();for(const e of v.edges){const key=JSON.stringify([e.source,e.target]);if(!group.has(key))group.set(key,[]);group.get(key).push(e)}
 for(const e of v.edges){const a=np.get(e.source),b=np.get(e.target),p=group.get(JSON.stringify([e.source,e.target])),offset=(p.indexOf(e)-(p.length-1)/2)*18;let points,lx,ly;
  if(a.id===b.id){points=[[a.x+a.w/2,a.y-12],[a.x+a.w/2+65,a.y-90],[a.x+a.w/2+65,a.y+90],[a.x+a.w/2,a.y+12]];lx=a.x+a.w/2+55;ly=a.y-45}
  else if(a.x===b.x){let x=a.x+a.w/2,y=a.y,z=b.y,ox=65+offset;points=[[x,y],[x+ox,y],[x+ox,z],[x,z]];lx=x+ox*.8;ly=(y+z)/2}
  else{let x=a.x+a.w/2,y=a.y+offset/2,z=b.x-b.w/2,w=b.y+offset/2,m=(x+z)/2;points=[[x,y],[m,y],[m,w],[z,w]];lx=m;ly=(y+w)/2+offset-8}es.push({id:e.id,points,lx,ly})}
 return {engine:'fallback',width:Math.max(420,...nodes.map(n=>n.x+n.w/2+100)),height:Math.max(300,120+maxRows*140),nodes,edges:es}
}
function capView(v){const keep=v.nodes.slice(0,150),ids=new Set(keep.map(n=>n.id)),edges=v.edges.filter(e=>ids.has(e.source)&&ids.has(e.target)).slice(0,350);return {...v,nodes:keep,edges,omitted:(v.omitted||0)+v.nodes.length-keep.length,omittedEdges:v.edges.length-edges.length}}
function layoutKey(v){return JSON.stringify([v.nodes.map(n=>n.id),v.edges.map(e=>[e.id,e.source,e.target])])}
function fitZoom(){if(!viewState)return;const {width,height}=viewState.layout;zoom=Math.max(.08,Math.min(1.15,($('canvas').clientWidth-24)/width,($('canvas').clientHeight-24)/height));sizeSVG()}
function sizeSVG(){if(!viewState)return;const {width,height}=viewState.layout,svg=$('svg');svg.style.width=Math.round(width*zoom)+'px';svg.style.height=Math.round(height*zoom)+'px';$('scale').textContent=Math.round(zoom*100)+'%'}
function zoomBy(f){if(!viewState)return;const c=$('canvas'),prev=zoom,cx=(c.scrollLeft||0)+c.clientWidth/2,cy=(c.scrollTop||0)+c.clientHeight/2;zoom=Math.max(.08,Math.min(3,zoom*f));sizeSVG();c.scrollLeft=Math.max(0,cx*zoom/prev-c.clientWidth/2);c.scrollTop=Math.max(0,cy*zoom/prev-c.clientHeight/2)}
function truncate(s,n){const chars=Array.from(s||'');return chars.length>n?chars.slice(0,n-1).join('')+'…':s}
function draw(v,l){
 const svg=$('svg');svg.replaceChildren();svg.setAttribute('viewBox','0 0 '+l.width+' '+l.height);
 const defs=S('defs');for(const [id,col] of Object.entries({default:'#7c9791',...stateColor,selected:'#246c5a'})){const marker=S('marker',{id:'arrow-'+id,markerWidth:8,markerHeight:8,refX:8,refY:3.5,orient:'auto'});marker.append(S('path',{d:'M0 0 L8 3.5 L0 7 Z',fill:col}));defs.append(marker)}svg.append(defs);
 const nodeMap=new Map(v.nodes.map(n=>[n.id,n])),edgeMap=new Map(v.edges.map(e=>[e.id,e]));
 for(const e of l.edges){const item=edgeMap.get(e.id);if(!item)continue;const p=e.points;let d='M'+p[0].join(' ');if((p.length-1)%3===0)for(let i=1;i<p.length;i+=3)d+=' C'+p.slice(i,i+3).map(x=>x.join(' ')).join(' ');else for(const a of p.slice(1))d+=' L'+a.join(' ');
  const near=selected?.type==='node'&&[item.source,item.target].some(id=>nodeMap.get(id)?.nodeId===selected.id),sel=selected?.type==='edge'&&selected.edgeId===item.id,color=item.change||((near||sel)?'selected':'default'),stroke=stateColor[color]||(color==='selected'?'#246c5a':'#7c9791');
  const labels=[...new Set(item.labels||[])],label=labels.length===1?labels[0]:kindLabel(item.kind),suffix=item.originalIds.length>1?' ×'+item.originalIds.length:'';
  const group=S('g',{class:'arc',tabindex:0,role:'button','aria-label':label+suffix,'data-edge':item.id});
  group.append(S('path',{d,stroke:'transparent','stroke-width':20,fill:'none'}),S('path',{d,class:'line',stroke,fill:'none','stroke-width':near||sel?2.5:1.6,'stroke-dasharray':item.projected||item.change==='removed'?'5 4':'none','marker-end':'url(#arrow-'+color+')'}),S('text',{x:e.lx,y:e.ly-6,'text-anchor':'middle','font-size':12,fill:stroke,class:'label-text'},truncate(label,18)+suffix),S('title',{},labels.join(' / ')||kindLabel(item.kind)));
  const click=()=>{selected={type:'edge',originalIds:item.originalIds,removed:item.change==='removed',edgeId:item.id};renderSide();draw(v,l)};group.addEventListener('click',click);group.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();click()}});svg.append(group)
 }
 for(const p of l.nodes){const n=nodeMap.get(p.id);if(!n)continue;const [fill,stroke0]=colors[n.role==='local'?(n.childCount?'compound':'local'):n.role]||colors.local;const sel=selected?.type==='node'&&selected.id===n.nodeId,stroke=stateColor[n.change]||(sel?'#246c5a':stroke0),x=p.x-p.w/2,y=p.y-p.h/2;
  const group=S('g',{class:'vertex',tabindex:0,role:'button','aria-label':n.label+(n.childCount?'、内部グラフ':''),'data-node':n.nodeId,'data-view-id':n.id});
  const title=n.label||n.nodeId,kind=n.role==='external'?'外部参照':n.role==='boundary'?'境界':typeNames[n.kind]||n.kind;
  group.append(S('rect',{class:'main',x,y,width:p.w,height:p.h,rx:9,fill,stroke,'stroke-width':sel||n.change?2.5:1.2,'stroke-dasharray':n.role!=='local'||n.change==='removed'?'5 3':'none'}),S('text',{x:x+13,y:y+18,'font-size':10,fill:'#67847a'},kind),S('text',{x:x+13,y:y+p.h/2+11,'font-size':15,'font-weight':620,fill:'#234039'},truncate(title,Math.max(9,Math.floor((p.w-27)/14)))),S('title',{},title));
  if(n.childCount)group.append(S('text',{x:x+p.w-11,y:y+p.h-8,'text-anchor':'end','font-size':11,fill:'#467369'},'› '+n.childCount));
  if(n.change)group.append(S('text',{x:x+p.w-10,y:y+18,'font-size':12,'font-weight':700,'text-anchor':'end',fill:stroke},n.change==='added'?'+':n.change==='removed'?'−':'●'));
  const click=()=>goNode(n.nodeId,n.role,n.change==='removed');group.addEventListener('click',click);group.addEventListener('keydown',ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();click()}});svg.append(group)
 }
 if(!v.nodes.length)svg.append(S('text',{x:l.width/2,y:l.height/2,'text-anchor':'middle',fill:'#71817d','font-size':15},'表示する頂点がありません'));
 viewState={view:v,layout:l};if(fitting){fitZoom();fitting=false}else sizeSVG();$('layoutEngine').textContent=l.engine==='dot'?'Graphviz':'簡易配置'
}
function setInspector(open){const changed=$('inspector').hidden===open;$('inspector').hidden=!open;$('layout').classList.toggle('with-inspector',open);if(changed){fitting=true;requestAnimationFrame(()=>{if(viewState&&fitting){fitZoom();fitting=false}})}}
function clearSelection(){selected=null;sourceRequest++;$('side').replaceChildren();setInspector(false)}
function updateModeButtons(){for(const b of document.querySelectorAll('[data-mode]')){b.disabled=!comparisonOpen;b.classList.toggle('active',b.dataset.mode===mode);b.setAttribute('aria-pressed',String(b.dataset.mode===mode))}}
function updateRoleButtons(){for(const [role,id] of [['design','designView'],['observed','observedView']]){$(id).classList.toggle('active',viewRole===role);$(id).setAttribute('aria-pressed',String(viewRole===role))}$('comparison').setAttribute('aria-expanded',String(!$('comparebar').hidden))}
function roleSnap(id,removed=false){const s=snapshot();if(comparisonOpen&&base&&(removed||!nodeBy(s?.graph,id)))return base;return s}
function scopeMeta(){const s=roleSnap(scope),n=nodeBy(s?.graph,scope);return {s,n}}
async function render(){
 const serial=++renderSerial,g=graph();if(!g)return;
 for(const id of ['designView','observedView','comparison','minus','plus','fit'])$(id).disabled=false;
 let view=makeView(g),layoutView=view;
 if(comparisonOpen&&base&&head){const a=makeView(base.graph),b=makeView(head.graph);layoutView=mergeViews(a,b,collectStatus());if(!layoutView.breadcrumbs.length&&a.breadcrumbs.length)layoutView.breadcrumbs=a.breadcrumbs;if(mode==='diff')view=layoutView}
 layoutView=capView(layoutView);const allowed=new Set(layoutView.nodes.map(n=>n.id)),allowedEdges=new Set(layoutView.edges.map(e=>e.id));view=capView({...view,nodes:view.nodes.filter(n=>allowed.has(n.id)),edges:view.edges.filter(e=>allowedEdges.has(e.id))});view.omitted=Math.max(view.omitted||0,layoutView.omitted||0);view.omittedEdges=Math.max(view.omittedEdges||0,layoutView.omittedEdges||0);
 $('title').textContent=g.title;$('meta').textContent=g.nodes.length+' 頂点 / '+g.edges.length+' 関係';
 $('viewStats').textContent=view.nodes.length+' 頂点 / '+view.edges.length+' 関係'+(view.hiddenCount?'（内部に '+view.hiddenCount+' 関係）':'')+(view.omitted||view.omittedEdges?' ／ 表示上限：'+view.omitted+' 頂点・'+view.omittedEdges+' 辺を省略':'');
 const crumbs=$('crumbs');crumbs.replaceChildren(button('全体',()=>navigate(null)));for(const c of view.breadcrumbs||[])crumbs.append(create('span','','›'),button(c.label,()=>navigate(c.id)));
 $('back').disabled=!scope;const {s,n}=scopeMeta();$('scopeDetail').hidden=!(n&&(n.description||(s.graph.links||[]).some(l=>l.target.kind==='node'&&l.target.id===n.id)));
 $('diffLegend').hidden=!(comparisonOpen&&mode==='diff');if(comparisonOpen&&base&&head){const c=collectStatus().collections;$('footer').textContent='差分：頂点 +'+c.nodes.added.length+' −'+c.nodes.removed.length+' 変更 '+c.nodes.changed.length+' ／ 辺 +'+c.edges.added.length+' −'+c.edges.removed.length+' 変更 '+c.edges.changed.length}else $('footer').textContent=viewRole==='observed'?'静的解析結果（実行時の呼出し・順序は未確定）':'設計グラフ';
 updateRoleButtons();updateModeButtons();renderSide();
 const key=layoutKey(layoutView),cached=offline?DEMO.layouts[key]:layoutCache.get(key);if(cached){draw(view,cached);return}draw(view,fallback(layoutView));if(!offline&&auth){try{const l=await api('/v1/layout',{nodes:layoutView.nodes.map(n=>({id:n.id})),edges:layoutView.edges.map(e=>({id:e.id,source:e.source,target:e.target}))});if(l.engine==='dot'){if(layoutCache.size>=40)layoutCache.delete(layoutCache.keys().next().value);layoutCache.set(key,l);if(serial===renderSerial){fitting=true;draw(view,l)}}}catch{}}
}
function navigate(id){scope=id;clearSelection();fitting=true;render()}
function goNode(id,role,removed=false){const s=roleSnap(id,removed),n=nodeBy(s?.graph,id);if(!n)return;const children=s.graph.nodes.some(x=>x.parentId===id);
 if(children&&role!=='boundary'){navigate(id);return}
 if(role!=='boundary'&&(n.parentId??null)!==scope)scope=n.parentId??null;
 selected={type:'node',id,removed:s===base};fitting=true;render()
}
function renderSide(){
 sourceRequest++;const b=$('side');b.replaceChildren();if(!selected){setInspector(false);return}
 if(selected.type==='edge'){
  $('sideTitle').textContent='関係';setInspector(true);for(const id of selected.originalIds){const current=snapshot(),s=(selected.removed||!current.graph.edges.some(x=>x.id===id))&&base?base:current,g=s.graph,e=g.edges.find(x=>x.id===id);if(!e)continue;const card=create('div','edge-record');card.append(create('h3','',e.label||kindLabel(e.kind)),create('p','minor',(nodeBy(g,e.source.nodeId)?.label||e.source.nodeId)+' → '+(nodeBy(g,e.target.nodeId)?.label||e.target.nodeId)));if(e.condition)card.append(create('p','minor',e.condition));card.append(button('始点へ',()=>goNode(e.source.nodeId,'external',s===base),'rel'),button('終点へ',()=>goNode(e.target.nodeId,'external',s===base),'rel'));appendLinks(card,g,'edge',id,s);b.append(card)}return
 }
 const s=roleSnap(selected.id,selected.removed),n=nodeBy(s?.graph,selected.id);if(!n){clearSelection();return}setInspector(true);$('sideTitle').textContent=typeNames[n.kind]||n.kind;b.append(create('h3','',n.label),create('p','id',n.id));if(n.description)b.append(create('p','minor',n.description));if(n.actor)b.append(create('p','minor','実行主体：'+n.actor));
 const constraints=(s.graph.constraints||[]).filter(c=>c.target.id===n.id&&c.target.kind==='node');if(constraints.length){b.append(create('h4','','設計上の制約'));for(const c of constraints)b.append(create('p','minor',c.statement))}
 appendLinks(b,s.graph,'node',n.id,s,true)
}
function appendLinks(b,g,kind,id,s,auto=false){const ls=(g.links||[]).filter(l=>l.target.id===id&&l.target.kind===kind);if(!ls.length){if(kind==='node')b.append(create('p','minor','ソース参照なし'));return}
 b.append(create('h4','','対応ファイル'));let first=null;const source=ls.filter(l=>l.role==='source');
 for(const l of ls){const el=button(l.path,()=>openLink(l,s,el),'link');el.append(create('span','',(l.symbol||l.role)+(l.span?' ／ '+l.span.startLine+'–'+l.span.endLine+'行':'')));b.append(el);if(source.length===1&&l===source[0])first=[l,el]}if(auto&&first)openLink(first[0],s,first[1])
}
async function openLink(link,s,buttonEl){const request=++sourceRequest;try{let data;if(offline){const raw=DEMO.sources[link.path];if(raw===undefined)throw Error('サンプルにファイルがありません');const lines=raw.split(/\r?\n/);if(lines.at(-1)==='')lines.pop();const match=DEMO.sourceHashes[link.path]===link.sha256,from=match&&link.span?Math.max(1,link.span.startLine-3):1,end=match&&link.span?Math.min(lines.length,link.span.endLine+3):Math.min(lines.length,250);data={status:match?'matched':'changed',text:lines.slice(from-1,end).join('\n'),startLine:from,highlight:match?link.span:null}}
 else data=await api((s.graph.role==='observed'?'/v1/observed/links/':'/v1/links/')+encodeURIComponent(link.id)+'/content?ref='+encodeURIComponent(s.ref||'worktree'));
 if(request!==sourceRequest)return;$('side').querySelectorAll('.source-detail').forEach(n=>n.remove());const wrap=create('div','source-detail');wrap.append(create('p','minor','参照状態：'+({matched:'一致',changed:'変更あり・行位置未確定',unverified:'未確認'}[data.status]||data.status)));if(data.text!==undefined){const pre=create('pre','code');data.text.split('\n').forEach((line,i)=>{const num=data.startLine+i;pre.append(create('div',data.highlight&&num>=data.highlight.startLine&&num<=data.highlight.endLine?'highlight':'',String(num).padStart(3)+'  '+line))});wrap.append(pre)}else wrap.append(create('p','minor',data.reason||'読み込み不可'));buttonEl.after(wrap)
 }catch(e){if(request===sourceRequest)notice('ソースを表示できません：'+e.message,'error')}
}
async function loadLive(){
 if(offline||!auth||fetching)return;fetching=true;const role=viewRole,serial=roleSerial;
 try{const route=role==='observed'?'/v1/observed':'/v1/graph',s=await api(route);if(serial!==roleSerial)return;const old=role==='observed'?observedLive:live;if(role==='observed')observedLive=s;else live=s;
  $('status').textContent='ローカル接続中';$('auth').hidden=true;if($('notice').textContent.startsWith('更新失敗'))notice('');
  if((!old||old.baseSha256!==s.baseSha256)&&!comparisonOpen){if(scope&&!nodeBy(s.graph,scope)){scope=null;clearSelection()}else if(selected?.type==='node'&&!nodeBy(s.graph,selected.id)||selected?.type==='edge')clearSelection();fitting=true;render()}
 }catch(e){if(serial===roleSerial){$('status').textContent='更新失敗';notice('更新失敗：'+e.message+'。最後の表示を保持します。','error');if(!live)$('auth').hidden=false}}finally{fetching=false}
}
async function switchRole(role){const serial=++roleSerial;try{const s=offline?(role==='design'?DEMO.before:DEMO.observed):await api(role==='design'?'/v1/graph':'/v1/observed');if(serial!==roleSerial)return;if(role==='design')live=s;else observedLive=s;viewRole=role;comparisonOpen=false;base=head=null;$('comparebar').hidden=true;scope=null;clearSelection();fitting=true;notice('');render()}catch(e){if(serial===roleSerial)notice('グラフを取得できません：'+e.message,'warning')}}
function selectMode(m){if(!comparisonOpen)return;mode=m;if(m!=='diff'&&scope&&!nodeBy(graph(),scope))scope=null;clearSelection();fitting=true;updateModeButtons();render()}
async function compareLoad(){const serial=++roleSerial;try{const data=offline?{before:DEMO.before,after:DEMO.after}:await api('/v1/diff?from='+encodeURIComponent($('from').value)+'&to='+encodeURIComponent($('to').value));if(serial!==roleSerial)return;viewRole='design';base=data.before;head=data.after;comparisonOpen=true;$('comparebar').hidden=false;notice('');selectMode('diff')}catch(e){if(serial===roleSerial)notice('比較できません：'+e.message,'warning')}}
function closeCompare(){roleSerial++;comparisonOpen=false;base=head=null;$('comparebar').hidden=true;if(scope&&!nodeBy(graph(),scope))scope=null;clearSelection();fitting=true;notice('');render()}
$('connect').onclick=()=>{auth=$('token').value.trim();$('token').value='';loadLive()};$('token').onkeydown=e=>{if(e.key==='Enter')$('connect').click()};
$('designView').onclick=()=>switchRole('design');$('observedView').onclick=()=>switchRole('observed');$('comparison').onclick=()=>{if(!$('comparebar').hidden){closeCompare();return}if(offline)return compareLoad();$('comparebar').hidden=false;updateModeButtons();updateRoleButtons()};$('compareLoad').onclick=compareLoad;$('closeCompare').onclick=closeCompare;for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>selectMode(b.dataset.mode);
$('back').onclick=()=>navigate(scopeMeta().n?.parentId??null);$('scopeDetail').onclick=()=>{if(scope){selected={type:'node',id:scope,removed:roleSnap(scope)===base};renderSide()}};$('closeSide').onclick=()=>{clearSelection();if(viewState)draw(viewState.view,viewState.layout)};
$('plus').onclick=()=>zoomBy(1.2);$('minus').onclick=()=>zoomBy(1/1.2);$('fit').onclick=()=>fitZoom();
$('canvas').addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();zoomBy(e.deltaY<0?1.12:1/1.12)}},{passive:false});
if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>{if(viewState&&fitting)fitZoom()}).observe($('canvas'));
$('gitCompare').hidden=offline;$('demoCompare').hidden=!offline;$('auth').hidden=offline;
if(offline){live=DEMO.before;$('status').textContent='サンプル閲覧';render()}else{$('status').textContent='未接続';for(const id of ['designView','observedView','comparison','back','minus','plus','fit'])$(id).disabled=true;setInterval(loadLive,2500)}
