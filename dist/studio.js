import {setupHandoff} from './brief-view.js';
import {snapshot,filenames} from './release.js';
const scenario=$$scenario();
function $$scenario(){const choice=new URLSearchParams(location.search).get('evidence');return ['cleared','unknown','conflict','pending'].includes(choice)?choice:'original'}
import {answerMessage} from './studio-chat.js';
import {rankEvidence} from './studio-search.js';
import {addNote, getGraph} from './engine.js';

const offline = globalThis.INSPECTION_OFFLINE;
const $ = id => document.getElementById(id);
const paths = {
  chat:'<path d="M3 4.5h18v12H9l-5.5 4v-4H3zM7 9h10M7 12.5h6"/>',
  files:'<path d="M8 4h8l4 4v13H8zM15 4v5h5M5 17H3V2h10"/>',
  graph:'<circle cx="5" cy="12" r="2.5"/><circle cx="17" cy="5" r="2.5"/><circle cx="17" cy="19" r="2.5"/><path d="m7 11 8-5m-8 7 8 5"/>',
  calc:'<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M8 6h8M8 10h2m3 0h2m-7 4h2m3 0h2m-7 4h2m3 0h2"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  home:'<path d="m3 11 9-8 9 8M5 10v11h14V10M9 21v-8h6v8"/>',menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',
  panel:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M14 4v16"/>',close:'<path d="m5 5 14 14M19 5 5 19"/>',
  drawing:'<path d="M3 4h18v16H3zM6 16l5-7 3 3 4-5"/>',checklist:'<path d="m3 5 2 2 4-4m2 3h9M3 13l2 2 4-4m2 3h9M3 21l2 1 4-3m2 2h9"/>',
  send:'<path d="m3 3 19 8-19 9 4-7 8-2-8-2z"/>',note:'<path d="M4 3h16v13l-5 5H4zM15 21v-5h5M7 8h10m-10 4h7"/>',
  box:'<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10"/>'
};
function icon(name) {
  const i=document.createElement('i'); i.dataset.icon=name; i.setAttribute('aria-hidden','true');
  i.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">'+(paths[name]||paths.files)+'</svg>';return i;
}
for (const placeholder of document.querySelectorAll('i[data-icon]')) placeholder.replaceWith(icon(placeholder.dataset.icon));
function el(tag, text, cls) { const n=document.createElement(tag); if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n; }
function action(label, cb, cls) {const b=el('button',label,cls);b.type='button';b.addEventListener('click',cb);return b;}
function asset(path) {return offline?.assets?.[path] || './'+path;}
function docIcon(d){return ({PDF:'drawing',XLSX:'calc',CSV:'checklist',TXT:'note'})[d?.format]||'files';}
const localKey='inspection.studio.chat.v4.'+scenario;
let docs=[], originals=[], view='chat', selected='drawing-c', activeLocator='', selectedGraph='job', busy=false, pendingFocus=null;
let state={threads:[],active:''};
const newId=()=> globalThis.crypto?.randomUUID?.() || 't'+Date.now()+Math.random().toString(36).slice(2);
function newThread() {const t={id:newId(),title:'New conversation',messages:[]};state.threads.unshift(t);state.active=t.id;return t;}
function current(){return state.threads.find(t=>t.id===state.active);}
function saveState(){try {localStorage.setItem(localKey,JSON.stringify(state));}catch{ $('studio-status').textContent='Conversation is available in this open session.';}}
function restore(){
  try{const saved=JSON.parse(localStorage.getItem(localKey)||'null');if(Array.isArray(saved?.threads)){
    const threads=saved.threads.filter(t=>typeof t?.id==='string'&&typeof t.title==='string'&&Array.isArray(t.messages)&&t.messages.every(m=>['assistant','user'].includes(m.role)&&typeof m.text==='string'));
    if(threads.length)state={threads,active:threads.some(t=>t.id===saved.active)?saved.active:threads[0].id};
  }}catch{}
  if(!current())newThread();
}
function refreshDocs(){
  const notes=getGraph().nodes.filter(n=>n.type==='note'&&n.meta.origin==='Browser note');
  docs=[...originals,...notes.map(n=>({id:n.id,title:n.label,filename:n.label.replace(/[^\w -]+/g,'').trim().slice(0,65)+'.txt',format:'TXT',pages:[{locator:'Lines 1–'+n.body.split(/\r?\n/).length,text:n.body}],local:true}))];
  $('file-total').textContent=docs.length;$('index-status').textContent=docs.length+' linked files';
}
function fileFor(id){return docs.find(d=>d.id===id);}
function shortName(id){return ({'drawing-c':'Revision packet','traveler-1842':'Traveler 1842','quote-118':'Quote Q-118','inspection-1842':'Inspection log','note-07':'Shift handoff'})[id]||fileFor(id)?.title||'Source';}
function renderHistory(){
  const list=$('thread-list');list.replaceChildren();
  for(const t of state.threads){const btn=action(t.title,()=>{if(busy)return;state.active=t.id;saveState();closeOverlays();go('chat');renderChat();});btn.setAttribute('aria-current',String(t.id===state.active));btn.title=t.title;list.append(btn);}
}
function renderChat(){
  const messages=current().messages, log=$('messages');log.replaceChildren();
  $('welcome').hidden=!!messages.length;
  for(let index=0;index<messages.length;index++){
    const m=messages[index], row=el('article',undefined,'message '+m.role);
    if(m.role==='assistant'){
      const author=el('div',undefined,'author'),mark=new Image();mark.src=asset('assets/mark.svg');mark.alt='';author.append(mark,el('span','Job assistant'));row.append(author);
    }
    row.append(el('p',m.text,m.role==='assistant'?'message-text':''));
    if(m.citations?.length){
      const list=el('div',undefined,'sources');
      for(const c of m.citations){if(!fileFor(c.id))continue;const btn=action(shortName(c.id)+' · '+c.locator,()=>inspect(c.id,c.locator,true),'source-chip');list.append(btn);}
      row.append(list);
    }
    if(index===messages.length-1&&m.followUps?.length){const list=el('div',undefined,'followups');for(const q of m.followUps.slice(0,3))list.append(action(q,()=>sendQuestion(q)));row.append(list);}
    if (index===messages.length-1 && m.role==='assistant') {
      row.append(action('Prepare a shift handoff →',()=>go('handoff'),'handoff-jump'));
    }
    log.append(row);
  }
  renderHistory();requestAnimationFrame(()=>{$('conversation-scroll').scrollTop=$('conversation-scroll').scrollHeight;});
}
async function sendQuestion(value){
  const text=String(value||'').trim().slice(0,1500);if(!text||busy)return;
  const thread=current(), previous=[...thread.messages];busy=true;go('chat');closeOverlays();
  if(!previous.length)thread.title=text;
  thread.messages.push({role:'user',text});$('chat-input').value='';resizeInput();$('send').disabled=true;renderChat();saveState();
  try{
    refreshDocs();
    const response=await answerMessage(text,previous,docs,await rankEvidence(text,docs));
    thread.messages.push({role:'assistant',text:response.text,citations:(response.citations||[]).filter(c=>fileFor(c.id)?.pages.some(p=>p.locator===c.locator)),followUps:response.followUps||[]});
    const first=thread.messages.at(-1).citations[0];if(first)inspect(first.id,first.locator,false);
    $('studio-status').textContent='Response ready.';
  }catch{
    thread.messages.push({role:'assistant',text:'I couldn’t read the job records for that question. Open Source files to check the packet, then try again.',citations:[],followUps:[]});
  }finally{busy=false;$('send').disabled=!$('chat-input').value.trim();saveState();renderChat();if(!matchMedia('(max-width:650px)').matches)$('chat-input').focus();}
}
function resizeInput(){const t=$('chat-input');t.style.height='auto';t.style.height=Math.min(t.scrollHeight,120)+'px';$('send').disabled=busy||!t.value.trim();}
$('chat-form').addEventListener('submit',e=>{e.preventDefault();sendQuestion($('chat-input').value);});
$('chat-input').addEventListener('input',resizeInput);
$('chat-input').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();sendQuestion(e.currentTarget.value);}});
for(const b of document.querySelectorAll('[data-question]'))b.addEventListener('click',()=>sendQuestion(b.dataset.question));
$('new-thread').addEventListener('click',()=>{if(busy)return;if(current().messages.length)newThread();saveState();closeOverlays();go('chat');renderChat();$('chat-input').focus();});

function closeOverlays(restoreFocus=false){$('rail').classList.remove('open');$('inspector').classList.remove('open');$('scrim').hidden=true;$('open-menu').setAttribute('aria-expanded','false');if(restoreFocus&&pendingFocus?.isConnected)pendingFocus.focus();pendingFocus=null;}
function showOverlay(which){
  closeOverlays();pendingFocus=document.activeElement;$(which).classList.add('open');$('scrim').hidden=false;
  $('scrim').setAttribute('aria-label',which==='rail'?'Close navigation':'Close source inspector');
  if(which==='rail'){$('open-menu').setAttribute('aria-expanded','true');$('rail').querySelector('button').focus();}
  else $('close-inspector').focus();
}
$('open-menu').onclick=()=>showOverlay('rail');$('open-inspector').onclick=()=>showOverlay('inspector');
$('close-inspector').onclick=()=>closeOverlays(true);$('scrim').onclick=()=>closeOverlays(true);
document.addEventListener('keydown',e=>{
  if($('scrim').hidden)return;
  if(e.key==='Escape'){e.preventDefault();closeOverlays(true);return;}
  if(e.key!=='Tab')return;
  const overlay=document.querySelector('.rail.open,.inspector.open');
  const focusables=overlay?[...overlay.querySelectorAll('button:not(:disabled),a[href],input')].filter(n=>n.offsetParent!==null):[];
  if(!focusables.length)return;
  if(e.shiftKey&&document.activeElement===focusables[0]){e.preventDefault();focusables.at(-1).focus();}
  else if(!e.shiftKey&&document.activeElement===focusables.at(-1)){e.preventDefault();focusables[0].focus();}
});
for(const query of ['(max-width:650px)','(max-width:950px)'])matchMedia(query).addEventListener('change',()=>closeOverlays());
const browserFiles=new Map();
function docHref(d){
  if(d.local){const key=d.id;if(!browserFiles.has(key))browserFiles.set(key,URL.createObjectURL(new Blob([d.pages[0].text],{type:'text/plain;charset=utf-8'})));return browserFiles.get(key);}
  const path='shop-files/'+d.filename;
  if(!offline)return './'+path;
  if(!browserFiles.has(path)){
    const data=offline.assets[path],split=data.indexOf(','),raw=atob(data.slice(split+1)),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)),mime=data.slice(5,data.indexOf(';'));
    browserFiles.set(path,URL.createObjectURL(new Blob([bytes],{type:mime})));
  }
  return browserFiles.get(path);
}
async function download(href,filename){
  try {
    let url=href;
    if(!url.startsWith('blob:')&&!url.startsWith('data:')){
      if(!browserFiles.has(href)){
        const response=await fetch(href,{credentials:'same-origin'});
        if(!response.ok)throw new Error('File request failed');
        const blob=await response.blob();
        if(blob.type.includes('text/html'))throw new Error('File unavailable');
        browserFiles.set(href,URL.createObjectURL(blob));
      }
      url=browserFiles.get(href);
    }
    const a=el('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
  } catch {
    const message='The file could not be downloaded. Reload the workspace and try again.';
    $('file-status').textContent=message;$('studio-status').textContent=message;
    if(view!=='files'){const notice=el('p',message,'file-status');$('inspect-content').prepend(notice);}
  }
}
function inspect(id,locator='',show=false){
  const d=fileFor(id);if(!d)return;selected=id;activeLocator=locator;
  const panel=$('inspect-content'); panel.replaceChildren();
  const cover=el('figure',undefined,'doc-cover');
  if(id==='drawing-c'||id==='traveler-1842'){
    const im=new Image();im.alt=id==='drawing-c'?'Technical drawing of the open impeller':'Machined impeller from the sample production job';im.src=asset('assets/'+(id==='drawing-c'?'impeller-plan.webp':'impeller.webp'));cover.append(im);
  }else cover.append(icon(docIcon(d)));
  cover.append(el('small','IM-042 / '+d.format));
  panel.append(cover,el('p',d.format+' · '+(d.local?'Workspace note':'Sample source'),'inspect-type'),el('h2',d.title),el('p',d.filename,'filename'));
  const links=el('div',undefined,'doc-actions'),direct=docHref(d);
  if(d.format==='PDF'){
    const open=el('a','Open PDF','open-original');open.href=direct+'#page='+((locator.match(/\d+/)||[])[0]||1);open.target='_blank';open.rel='noopener';links.append(open);
  }
  const dl=el('a','Download record');dl.prepend(icon('download'));dl.href=direct;dl.download=d.filename;dl.addEventListener('click',event=>{event.preventDefault();download(direct,d.filename);});links.append(dl);panel.append(links);
  for(const p of d.pages){
    const item=el('div',undefined,'excerpt'+(p.locator===locator?' target':''));item.append(el('h3',p.locator),el('p',p.text));panel.append(item);
  }
  if(show&&matchMedia('(max-width:950px)').matches)showOverlay('inspector');
  if(show&&locator){requestAnimationFrame(()=>{const target=panel.querySelector('.target');if(target)panel.scrollTo({top:Math.max(0,target.offsetTop-panel.offsetTop-70)});});}
  else panel.scrollTop=0;
}
function renderFiles(){
  const list=$('files-list');list.replaceChildren();
  for(const d of docs){
    const b=action('',()=>inspect(d.id,'',true),'file-line'),im=el('span',undefined,'file-icon');im.append(icon(docIcon(d)));
    const desc=el('span');desc.append(el('b',d.title),el('small',d.filename));b.append(im,desc,el('span',d.format,'fmt'));list.append(b);
  }
}
$('download-pack').onclick=()=>download(asset('shop-files/sample-files.zip'),'Inspection-Job-1842-sample-files.zip');
$('import-note').addEventListener('change',async e=>{
  const file=e.target.files?.[0];e.target.value='';if(!file)return;
  try{
    if(!file.name.toLowerCase().endsWith('.txt')||file.size>16000)throw new Error('Choose a .txt file containing up to 4,000 characters.');
    const text=await file.text();if(!text.trim()||text.length>4000||text.includes('\u0000'))throw new Error('Choose a nonempty plain-text note of up to 4,000 characters.');
    const n=addNote({title:file.name.replace(/\.txt$/i,'').slice(0,100)||'Imported note',text,partId:'im-042',jobId:'job-1842'});
    refreshDocs();renderFiles();inspect(n.id,'',true);$('file-status').textContent='Added '+file.name+' to the job and its chat evidence.';
  }catch(err){$('file-status').textContent=err.message;}
});

const positions={'job':[50,48],'drawing-c':[23,17],'traveler-1842':[75,17],'quote-118':[16,74],'inspection-1842':[81,75],'note-07':[49,86]};
const edgeSpecs=[
 ['job','drawing-c','uses released revision'],['job','traveler-1842','runs against traveler'],['job','quote-118','compares the prior quote'],
 ['job','inspection-1842','tracks quality status'],['job','note-07','has shift handoff'],['drawing-c','quote-118','flags revision change'],
 ['drawing-c','inspection-1842','requires blade-edge photo'],['traveler-1842','inspection-1842','records operation 30'],['note-07','inspection-1842','requests inspection evidence']
];
function graphName(id){return id==='job'?'Job 1842':shortName(id);}
function renderGraph(){
  const board=$('graph-board');board.replaceChildren();
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('preserveAspectRatio','none');svg.setAttribute('aria-hidden','true');board.append(svg);
  for(const [a,b] of edgeSpecs){const line=document.createElementNS(svg.namespaceURI,'line');const from=positions[a],to=positions[b];for(const [key,val] of Object.entries({x1:from[0],y1:from[1],x2:to[0],y2:to[1],stroke:[a,b].includes(selectedGraph)?'#be8357':'#526048','stroke-width':'.32'}))line.setAttribute(key,val);svg.append(line);}
  for(const [id,[x,y]] of Object.entries(positions)){
    const b=action('',()=>selectGraph(id), 'graph-node'+(selectedGraph===id?' active':''));b.style.left=x+'%';b.style.top=y+'%';b.setAttribute('aria-pressed',String(selectedGraph===id));b.append(icon(id==='job'?'box':docIcon(fileFor(id))),el('span',graphName(id)));board.append(b);
  }
  const info=$('graph-info');info.replaceChildren(el('h2',graphName(selectedGraph)));
  const local=docs.filter(d=>d.local);
  if(local.length){
    const group=el('div',undefined,'graph-notes');
    group.append(el('p','Notes linked to job 1842','tiny-cap'));
    for(const d of local){
      const node=action(d.title,()=>selectGraph(d.id),'note-node');node.prepend(icon('note'));node.setAttribute('aria-pressed',String(d.id===selectedGraph));group.append(node);
    }
    info.append(group);
  }
  const edges=[...edgeSpecs,...local.map(d=>['job',d.id,'has imported note'])];
  const list=el('ul');for(const [a,b,relation] of edges.filter(e=>e[0]===selectedGraph||e[1]===selectedGraph)){const li=el('li');const other=a===selectedGraph?b:a;const button=action(graphName(other),()=>selectGraph(other),'relation');if(a===selectedGraph)li.append(document.createTextNode(relation+' · '),button);else li.append(button,document.createTextNode(' · '+relation));list.append(li);} info.append(list);
  if(selectedGraph!=='job')info.append(action('Inspect original source',()=>inspect(selectedGraph,'',true),'ink-btn'));
}
function selectGraph(id){selectedGraph=id;renderGraph();if(id!=='job')inspect(id,'',false);}

const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
function updateEstimate(){
  const f=fileFor('quote-118')?.fields;if(!f)return;
  const qty=$('lot').valueAsNumber,valid=Number.isInteger(qty)&&qty>=1&&qty<=100000;
  $('estimate-total').textContent=valid?money(qty*f.unitPrice):'Enter a whole quantity';$('estimate-chat').disabled=!valid;
}
function renderEstimate(){
  const f=fileFor('quote-118').fields,rows=$('cost-lines');rows.replaceChildren();
  for(const [label,key] of [['Machining','machining'],['Material','material'],['Inspection','inspection'],['Quoted unit rate','unitPrice']]){const row=el('div',undefined,'cost-row');row.append(el('span',label),el('b',money(f[key])));rows.append(row);}
  updateEstimate();
}
$('lot').oninput=updateEstimate;$('estimate-chat').onclick=()=>sendQuestion('What would '+$('lot').value+' units cost at the last quoted rate?');

let renderHandoff;
const views=['chat','files','graph','estimate','handoff'];
for(const btn of document.querySelectorAll('.about-demo'))btn.onclick=()=>{
  closeOverlays();$('about-dialog').showModal();
};
$('welcome-handoff').onclick=()=>go('handoff');
$('about-handoff').onclick=()=>{
  $('about-dialog').close();
  go('handoff');
  $('api-panel').open=true;
  $('api-panel').scrollIntoView({block:'nearest'});
};
function go(name){
  if(!views.includes(name))name='chat';
  view=name;closeOverlays();
  for(const key of views)$(key+'-view').hidden=key!==name;
  for(const b of document.querySelectorAll('[data-route]')){if(b.dataset.route===name)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
  if(name==='handoff'){
    inspect('inspection-1842','',false);
    renderHandoff?.().then(()=>{if($('api-panel').open)$('api-panel').scrollIntoView({block:'nearest'});});
  }
  if(name==='files'){refreshDocs();renderFiles();}
  if(name==='graph'){refreshDocs();renderGraph();}
  if(name==='estimate'){renderEstimate();inspect('quote-118','',false);}
}
for(const b of document.querySelectorAll('[data-route]'))b.onclick=()=>go(b.dataset.route);
async function launch(){
  if(offline)originals=offline.records;
  else {const response=await fetch('./shop-files/records.json');if(!response.ok)throw new Error();originals=await response.json();}
  const cache=new Map();
  async function readChecklist(file) {
    if(!cache.has(file)){
      const csv=offline?offline.checklists[file]:await fetch('./shop-files/'+file).then(r=>r.ok?r.text():'');
      cache.set(file,csv);
    }
    return cache.get(file);
  }
  function changeEvidence(evidence){
    const url=new URL(location.href);
    url.searchParams.set('evidence',evidence);
    for(const key of ['q','source','compareTo','role','quantity'])url.searchParams.delete(key);
    if(view==='handoff'){
      url.searchParams.delete('scenario');
      url.searchParams.set('view','handoff');
      url.searchParams.set('role',$('brief-role').value);
      if($('brief-role').value==='estimator' && $('brief-qty').validity.valid)url.searchParams.set('quantity',$('brief-qty').value);
    }else{
      url.searchParams.set('scenario','inspection');
      url.searchParams.delete('view');
    }
    location.assign(url);
  }
  const records=originals;
  originals=snapshot(records,scenario,await readChecklist(filenames[scenario]));
  renderHandoff=setupHandoff({records,readChecklist,scenario,inspect,shortName,el,action,money,changeEvidence});
  $('snapshot').value=scenario;
  $('snapshot').onchange=()=>changeEvidence($('snapshot').value);
  refreshDocs();restore();renderChat();inspect(selected);resizeInput();
  if(!offline)$('save-offline').addEventListener('click',event=>{event.preventDefault();download('./inspection-offline.zip','Inspection-Job-1842-offline.zip');});
  if(offline){$('save-offline').textContent='Offline copy';$('save-offline').removeAttribute('href');$('save-offline').removeAttribute('download');$('save-offline').prepend(icon('checklist'));}
  const params=new URLSearchParams(location.search);
  go(params.get('view')||'chat');
  if(params.get('source')&&fileFor(params.get('source')))inspect(params.get('source'),'',true);
  const seeded={quote:'Can we reuse the previous quote?',revision:'What changed between Rev B and Rev C?',inspection:'Can we release the job?'};
  const question=params.get('q')||(view==='chat' && seeded[params.get('scenario')]);
  if(question && current().messages.at(-2)?.text!==question){
    if(current().messages.length)newThread();
    await sendQuestion(question);
  }
  $('studio-status').textContent='Job files ready.';
}
window.addEventListener('storage',e=>{if(e.key?.startsWith('inspection.factory-demo.')){refreshDocs();if(view==='files')renderFiles();if(view==='graph')renderGraph();}});
launch().catch(()=>{const p=document.querySelector('.welcome>p');p.textContent='The source pack could not load. Reload this demo or open its downloadable offline edition.';$('send').disabled=true;});
