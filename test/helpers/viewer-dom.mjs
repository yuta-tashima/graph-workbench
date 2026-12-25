import vm from 'node:vm';
class E{
 constructor(tag='div',text=''){this.tagName=tag;this._text=text;this.children=[];this.attributes={};this.className='';this.style={};this.value='';this.hidden=false;this.disabled=false;this.parent=null;this.listeners={};this.clientWidth=1050;this.clientHeight=600;this.classList={toggle:(k,on)=>{const m=new Set(this.className.split(' ').filter(Boolean));on?m.add(k):m.delete(k);this.className=[...m].join(' ')}}}
 get textContent(){return this._text+this.children.map(c=>c.textContent).join('')}set textContent(t){this._text=String(t);this.children=[]}
 get options(){return this.children.filter(c=>c.tagName==='option')}
 append(...els){for(const el of els){const item=typeof el==='string'?new E('text',el):el;item.parent=this;this.children.push(item)}}
 replaceChildren(...els){this.children=[];this._text='';this.append(...els);if(this.tagName==='select'&&this.options.length)this.value=this.options[0].value}
 setAttribute(k,v){this.attributes[k]=String(v)}getAttribute(k){return this.attributes[k]}
 addEventListener(evt,fn){this.listeners[evt]=fn}
 click(){return this.onclick?.()??this.listeners.click?.()}
 after(el){const p=this.parent;if(!p)throw Error('no parent');p.children.splice(p.children.indexOf(this)+1,0,el);el.parent=p}
 remove(){if(this.parent)this.parent.children.splice(this.parent.children.indexOf(this),1)}
 querySelectorAll(selector){const matches=e=>selector.startsWith('.')?e.className.split(' ').includes(selector.slice(1)):selector.startsWith('[')?Object.hasOwn(e.attributes,selector.slice(1,-1)):e.tagName===selector;const result=[];function walk(n){for(const c of n.children){if(matches(c))result.push(c);walk(c)}}walk(this);return result}
}
function createDom(html){
 const ids=new Map();for(const m of html.matchAll(/<([a-zA-Z0-9]+)\b[^>]*\bid="([^"]+)"[^>]*>/g)){const e=new E(m[1]);e.hidden=/\shidden(?:\s|>)/.test(m[0]);ids.set(m[2],e)}
 const modes=['before','after','diff'].map(v=>{const e=new E('button');e.dataset={mode:v};return e});
 const doc={getElementById:id=>{if(!ids.has(id))throw Error('unknown ID: '+id);return ids.get(id)},createElement:tag=>new E(tag),createElementNS:(ns,tag)=>new E(tag),querySelectorAll:selector=>selector==='[data-mode]'?modes:[]};
 return {ids,modes,doc}
}

export function openViewer(html,options={}){const {ids,modes,doc}=createDom(html),ctx=vm.createContext({document:doc,location:{protocol:'file:',hostname:''},console,setInterval:()=>0,requestAnimationFrame:cb=>cb(),...options});for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(m[1],ctx);const svg=ids.get('svg'),node=id=>svg.querySelectorAll('[data-node]').find(n=>n.getAttribute('data-node')===id);return {ids,modes,ctx,svg,node}}
