import {gardenBoard,fitMix,measuredView} from './garden-fit.js';
import {cropSymbol,cropType} from './garden-art.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const range=n=>Array.from({length:n},(_,i)=>i);
const name=s=>[s.crop,s.variety].filter(Boolean).join(' · ');
const option=(value,label,selected)=>`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(label)}</option>`;
const button=(id,label,cls='',disabled=false)=>`<button type="button" data-gm="${id}" class="${cls}" ${disabled?'disabled':''}>${label}</button>`;
const localDate=()=>{const now=new Date();return new Date(+now-now.getTimezoneOffset()*60000).toISOString().slice(0,10);};
const icon='<img width="33" height="33" src="/assets/branding/pip-head-transparent.webp" alt="">';
const stages=['Keep','Plant','Review'];

// A visitor's phone settings never change. Hold only while the dialog is
// visible, and discard any request that resolves after close or a tab switch.
function gardenScreen(button,persist){
 const trusted=['https://www.hydropip.com','https://hydropip.com'];
 let host=null;
 if(window.parent!==window){
  let referrer='';
  try{referrer=new URL(document.referrer).origin;}catch{}
  if(trusted.includes(referrer))host=referrer;
  else if(!referrer&&location.origin==='https://hydropip-pip-api.onrender.com')host=trusted[0];
 }
 let opened=false,enabled=true,away=false,owner=null;
 function show(state){
  const label={active:'Screen stays awake. Tap to allow sleep.',off:'Keep screen awake',
   waiting:'Requesting screen wake lock',paused:'Screen may sleep. Tap to retry.',
   unsupported:'Screen wake lock is unavailable in this browser.'}[state];
  button.dataset.state=state;
  button.title=label;
  button.setAttribute('aria-label',label);
  button.setAttribute('aria-pressed',String(state==='active'));
  button.disabled=state==='unsupported';
  button.querySelector('span').textContent=state==='paused'?'Keep awake':state==='unsupported'?'Auto-lock':state==='waiting'?'Wait…':'Awake';
 }
 const post=(id,action)=>window.parent.postMessage({type:'HYDROPIP_GARDEN_WAKE',id,action},host);
 function stop(state='off'){
  const old=owner;
  owner=null;
  if(old){
   clearTimeout(old.timer);clearInterval(old.pulse);
   if(old.remote)post(old.id,'stop');
   if(old.lock&&!old.lock.released)old.lock.release().catch(()=>{});
  }
  show(state);
 }
 function waitForHost(current,ms){
  clearTimeout(current.timer);
  current.timer=setTimeout(()=>{if(current===owner)stop('paused');},ms);
 }
 async function start(){
  if(!opened||!enabled||away||document.hidden||owner)return;
  const current=owner={id:crypto.randomUUID(),remote:Boolean(host)};
  show('waiting');
  if(host){
   waitForHost(current,7000);
   post(current.id,'start');
   return;
  }
  if(!navigator.wakeLock){stop('unsupported');return;}
  try{
   const lock=await navigator.wakeLock.request('screen');
   if(current!==owner||document.hidden||lock.released){
    if(current===owner)stop('paused');
    await lock.release();return;
   }
   current.lock=lock;
   lock.addEventListener('release',()=>{if(current===owner)stop('paused');},{once:true});
   show('active');
  }catch{if(current===owner)stop('paused');}
 }
 if(host)window.addEventListener('message',event=>{
  const data=event.data,current=owner;
  if(!current||event.origin!==host||event.source!==window.parent||
     data?.type!=='HYDROPIP_GARDEN_WAKE_STATUS'||data.id!==current.id)return;
  if(data.status!=='active'){stop(data.status==='unsupported'?'unsupported':'paused');return;}
  show('active');
  waitForHost(current,42000);
  current.pulse??=setInterval(()=>{if(current===owner)post(current.id,'renew');},18000);
 });
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else void start();});
 window.addEventListener('pagehide',()=>{away=true;stop();});
 window.addEventListener('pageshow',()=>{away=false;void start();});
 button.onclick=()=>{
  if(!opened)return;
  enabled=!owner;
  persist(enabled);
  if(enabled)void start();else stop();
 };
 return {
  enter(preference){opened=true;enabled=preference!==false;show('off');void start();},
  leave(){opened=false;stop();}
 };
}

export function initGardenMode({request,context,refresh,navigate}){
 const dialog=document.createElement('dialog');
 dialog.className='gm';dialog.setAttribute('aria-label','Garden mode');
 dialog.innerHTML=`<svg width="0" height="0" aria-hidden="true" style="position:absolute"><defs></defs></svg>
   <header>${icon}<div><strong>Garden mode</strong><small></small></div><button type="button" class="gm-awake"><span>Awake</span><i aria-hidden="true"></i></button>${button('close','Close','link')}</header>
   <div class="gm-screen"></div><div class="gm-message" role="status" aria-live="polite"></div>`;
 document.body.append(dialog);
 const screen=dialog.querySelector('.gm-screen'),message=dialog.querySelector('.gm-message');
 const lookup=s=>dialog.querySelector(s);
 const entry=document.createElement('div');
 entry.className='gm-entry';
 entry.innerHTML=button('open',icon+'Garden mode','start')+button('note','+ Quick note','quick');
 document.querySelector('.workspace-navigation .project-switcher').after(entry);
 const desk=document.createElement('button');
 desk.type='button';desk.className='btn gm-desktop';desk.textContent='Garden mode';
 document.querySelector('.crop-actions').prepend(desk);
 let scope,view,tower,draft,step,panel,focused,brush,undo,date,board,mix,bright,note,notes,receipt,busy=false,generation=0;
 let storageOK=true,picker=null,lastSeed=null;
 const same=()=>scope&&scope.member===context()?.member&&scope.project===context()?.project;
 // Share one drawing across every pot and variety. Add it on first use,
 // including crops entered for the first time while the dialog is open.
 const defs=lookup('defs');
 function artwork(seed){
  const type=cropType(seed),id='garden-crop-'+type;
  if(!document.getElementById(id))defs.insertAdjacentHTML('beforeend',cropSymbol(type));
  return '#'+id;
 }
 const plant=seed=>`<svg class="gm-plant" viewBox="0 0 50 50" aria-hidden="true"><use href="${artwork(seed)}"/></svg>`;
 const base=()=>'/api/pip/projects/'+encodeURIComponent(scope.project);
 const version=()=>({baseRevision:view.plan?.revision||0,fingerprint:view.fingerprint});
 const key=kind=>'hydropip:gardenDraft:'+JSON.stringify([scope.member,scope.project,kind]);
 const load=kind=>{try{return JSON.parse(sessionStorage.getItem(key(kind)));}catch{return null;}};
 function store(kind,value){
  try{if(value!=null)sessionStorage.setItem(key(kind),JSON.stringify(value));else sessionStorage.removeItem(key(kind));}
  catch{storageOK=false;}
 }
 const shared=()=>view.plan?.turnoverDrafts?.[tower];
 const changed=()=>draft.remove.length+draft.add.length>0;
 const counts=()=>`${kept().length} staying · ${draft.remove.length} to clear · ${draft.add.length} new`;
 const occupants=()=>board.indices.filter(i=>board.growing.has(i));
 const kept=()=>occupants().filter(i=>!draft.remove.includes(i));
 const redraw=()=>{board=gardenBoard(measuredView(view,draft.measurements),tower,draft.remove,draft.add);};
 const notify=text=>{message.textContent=text||'';};
 const defaultNote=()=>({id:crypto.randomUUID(),type:'Plant',detail:'',where:'',condition:''});
 const wake=gardenScreen(lookup('.gm-awake'),enabled=>store('screenAwake',enabled));
 dialog.addEventListener('close',()=>{if(!dialog.open)wake.leave();});
 function close(){
  if(busy)return;
  wake.leave();
  generation++;picker=null;lastSeed=null;scope=null;view=null;notes=null;note=null;board=null;draft=null;receipt=null;undo=null;
  screen.inert=false;dialog.close();screen.replaceChildren();defs.replaceChildren();notify('');lookup('header small').textContent='';
 }
 function loadTower(n){
  tower=n;focused=null;undo=null;receipt=null;panel='';step=0;date=localDate();bright='';mix=[];
  const local=load(tower),saved=shared();
  const valid=d=>d?.fingerprint===view.fingerprint&&Array.isArray(d.remove)&&Array.isArray(d.add)&&
    d.add.every(a=>view.inventory.some(s=>s.seedId===a.seedId)&&!view.plan?.slots.some(s=>s.index===a.index&&['plant_now','plant_later'].includes(s.status)));
  const resume=valid(local)&&local.baseRevision===version().baseRevision?local:valid(saved)?saved:null;
  draft=resume?structuredClone(resume):{remove:[],add:[],method:'direct_sow'};
  draft.measurements||={};
  brush=view.inventory.find(s=>s.packsOnHand>0)?.seedId||view.inventory[0]?.seedId||'';
  note=load('note'+tower)||defaultNote();redraw();
  if(resume)step=1;
  if(!occupants().length&&view.shape)step=1;
  return resume?(resume===local?'Restored the changes in this tab.':'Opened your shared draft. Nothing has been recorded.'):
    saved||local?'The map changed. The old draft was left out. Check the current pots.':'';
 }
 async function open(withNote=false,planting=false){
  if(dialog.open||busy)return;
  scope=context();
  if(!scope){document.querySelector('#proWorkspaceStatus').textContent='Choose a grow notebook first.';return;}
  const started=++generation;
  lookup('header small').textContent=scope.title;dialog.showModal();notify('Opening your garden…');
  wake.enter(load('screenAwake'));
  try{
   const result=await request(base()+'/tower-plan');
   if(started!==generation||!same())return;
   view=result;notes=null;lastSeed=load('repeatSeed');
   const saved=Number(Object.keys(view.plan?.turnoverDrafts||{})[0]);
   const last=load('last');
   let status='';
   if(view.shape)status=loadTower((last>0&&last<=view.shape.towers?last:saved>0&&saved<=view.shape.towers?saved:1));
   else{tower=0;panel='';note=load('note0')||defaultNote();}
   if(planting&&view.shape)step=1;
   if(withNote)panel='note';
   render(status);
   request(base()+'/readings').then(result=>{
    if(started!==generation||!same())return;
    notes=result.readings||[];
    if(lookup('.gm-history'))lookup('.gm-history').innerHTML=historyMarkup();
   }).catch(()=>{if(started===generation&&lookup('.gm-history'))lookup('.gm-history').textContent='Recent notes unavailable.';});
  }catch(e){
   if(started===generation&&same()){notify(e.message);screen.innerHTML=button('retry','Try again','primary');}
  }
 }
 entry.onclick=e=>{const b=e.target.closest('button');if(b)open(b.dataset.gm==='note');};
 desk.onclick=()=>open();
 document.addEventListener('hydropip:garden-open',()=>open());
 dialog.oncancel=e=>{e.preventDefault();if(busy)return;if(picker)leavePicker();else close();};
 setInterval(()=>{if(scope&&!same()){busy=false;close();}},300);
 function edit(fn){
  undo=structuredClone(draft);
  fn();
  draft.operationId=crypto.randomUUID();
  store(tower,{...draft,...version()});
  receipt=null;redraw();
 }
 function nav(){
  const picker=`<select aria-label="Choose tower" data-input="tower">${range(view.shape.towers).map(k=>option(k+1,'Tower '+(k+1)+(view.plan?.turnoverDrafts?.[k+1]?' •':''),tower)).join('')}</select>`;
  return `<div class="gm-nav">${picker}<div>${stages.map((label,k)=>button('step:'+k,label,k===step&&!panel?'active':'',k===2&&!changed())).join('')}</div></div>`;
 }
 function mapMarkup(){
  let cells='',clear=0;
  const keep=step===0,cols=view.shape.pots;
  const codes=new Map(),keyRows=[];
  function tag(c){
   if(!codes.has(name(c))){
    const code=c.crop.slice(0,2).trim()||'?';
    const num=[...codes.values()].filter(x=>x.startsWith(code)).length;
    codes.set(name(c),code+(num?num+1:''));
    keyRows.push(`<span>${plant(c)}<b>${esc(codes.get(name(c)))}</b> ${esc(name(c))}${c.spacing?' · '+esc(c.spacing)+'″':''}</span>`);
   }
   return esc(codes.get(name(c)));
  }
  for(let l=view.shape.levels;l>=1;l--){
   cells+=`<button class="gm-level" data-gm="level:${l}" aria-label="${keep?'Toggle plants on':'Fill open pots on'} level ${l}">${l}</button>`;
   for(const i of board.indices.filter(i=>board.level(i)===l)){
    const c=keep?board.growing.get(i):board.filled.get(i);
    const conflict=!keep&&board.conflict(i,c?.spacing)!==undefined;
    const state=keep?(c?draft.remove.includes(i)?'clear':'kept':'empty'):
      board.reserved.has(i)?'planned':board.fixed.has(i)?'kept':c?'new':conflict?'space':'empty';
    const label=({clear:'Clear',kept:'Keep',planned:'Reserved',new:'New',empty:'Open',space:'Leave open'})[state];
    if(state==='space')clear++;
    cells+=`<button type="button" class="gm-pot ${state} ${c&&conflict?'clash':''} ${focused===i?'picked':''}" data-gm="pot:${i}" aria-label="${esc(board.label(i)+' · '+label+(c?' '+name(c):'')+(!board.fixed.has(i)&&(!keep||!c)?' · Choose seed':''))}">
      ${c?plant(c)+'<small>'+tag(c)+'</small>':state==='space'?'':'+'}
      ${state==='kept'?'<b>✓</b>':state==='clear'?'<b>×</b>':state==='planned'?'<b>P</b>':''}</button>`;
   }
  }
  return `<div class="gm-card gm-board"><div class="gm-grid" style="--pots:${cols}"><span>LV</span>${range(cols).map(f=>`<span>${board.face(f)===bright?'☀ ':''}${board.face(f)}</span>`).join('')}${cells}</div>
    <div class="gm-legend"><span>✓ ${kept().length} kept</span>${keep?`<span>× ${draft.remove.length} clear</span>`:`<span>${draft.add.length} new</span><span>▧ ${clear} for space</span>`}${board.indices.some(i=>board.reserved.has(i))?'<span>P planned</span>':''}</div></div>
    ${keyRows.length?`<div class="gm-key">${keyRows.join('')}</div>`:''}`;
 }
 function advice(){
  const i=focused;
  if(i===null)return step===0?'Tap a plant to switch between keep and clear. Tap a level number for the whole row.':
    'Tap a pot to choose a seed. Tap a level number to fill it with the selected variety. Checks mark plants staying.';
  const c=step===0?board.growing.get(i):board.filled.get(i);
  const j=board.conflict(i,c?.spacing),other=board.filled.get(j);
  const info=c?name(c)+(c.spacing?' · '+c.spacing+'″':'')+(c.status?' · '+c.status.replaceAll('_',' '):''):'Open';
  if(step===0)return board.label(i)+' · '+info+' · '+(draft.remove.includes(i)?'Will clear':'Keeping');
  if(board.reserved.has(i))return board.label(i)+' · '+info+' · Reserved in My tower map.';
  return board.label(i)+' · '+info+(other?' · Allow space for '+other.crop+' at T'+(Math.floor(j/board.indices.length)+1)+' '+board.label(j)+'.':'');
 }
 function work(){
  const keep=step===0,has=occupants().length>0;
  return `<div class="gm-work ${keep?'gm-keep':'gm-sow'}"><div class="gm-actions">
    <div class="gm-row"><div><h2>${keep?'What’s staying?':'Plant open pots'}</h2><small>${counts()}</small></div>${button('note','+ Note','soft')}</div>
    ${keep?`<div class="gm-line">${button('clear','Clear tower','danger',!has)}${button('keep','Keep all','soft',!has)}${button('undo','Undo','link',!undo)}</div>`:
    `<div class="gm-line">${button('mix','Fit seed mix','soft')}${button('spacing','Spacing','soft')}${button('undo','Undo','link',!undo)}</div>
      ${view.inventory.length?`<div class="gm-line"><select aria-label="Seed for filling a level or tower" data-input="brush">${[...view.inventory].sort((a,b)=>name(a).localeCompare(name(b))).map(s=>option(s.seedId,name(s)+(s.spacing?' · '+s.spacing+'″':''),brush)).join('')}</select>${button('fill','Fill tower','outline')}</div>`:'<p class="gm-help">Tap an open pot to add your first seed.</p>'}`}
    <div class="gm-help" aria-live="polite">${esc(advice())}</div>
    ${!keep&&board.missing()?`<p class="gm-warn">${esc(board.missing())} You can also enter measurements in Fit seed mix.</p>`:''}
    ${view.unmapped.length?button('go:crops','Locate unmapped plants','outline'):''}
    <div class="gm-tools">${button('go:crops','My tower map','link')}${button('go:seeds','Seed Vault','link')}${button('go:profile','Profile','link')}</div>
    ${load(tower)?button('reset','Reset edits in this tab','link'):''}
    ${shared()?button('discard','Discard saved draft','link'):''}
    </div><div class="gm-plot">${mapMarkup()}</div></div>
    <footer>${keep?button('step:1','Choose seeds →','primary'):button('step:2',changed()?`Review · ${draft.remove.length} out / ${draft.add.length} in →`:'Review turnover →','primary',!changed())}
    ${keep&&draft.remove.length?button('step:2',draft.add.length?'Review':'Clear only','outline'):''}</footer>`;
 }

 function measurementFields(){
  const fields=new Map(),profile=view.profile;
  if(view.shape.levels>1&&!(profile.levelSpacingInches>0))fields.set('levelSpacingInches','Between levels');
  if(view.shape.pots>1&&!(profile.potSpacingInches>0))fields.set('potSpacingInches','Between pots on one level');
  if([...board.fixed.keys()].some(i=>!board.here(i))&&!(profile.towerSpacingInches>0))fields.set('towerSpacingInches','Between towers');
  const original=gardenBoard(measuredView(view),tower,draft.remove,draft.add);
  const crops=[...original.filled.values(),...mix.map(r=>original.seeds.get(r.seedId))];
  for(const c of crops){
   if(c.spacing>0)continue;
   const id=original.seeds.has(c.sourceSeedId)?c.sourceSeedId:c.id||c.seedId;
   if(!fields.has(id))fields.set(id,name(c)+' mature spacing');
  }
  if(!fields.size)return '';
  return `<div class="gm-card"><h3>Measure in inches</h3>
    <small>Use center-to-center distances and packet spacing. These measurements stay with this draft. Your Profile and Seed Vault stay unchanged.</small>
    ${[...fields].map(([id,label])=>`<label>${esc(label)}<input type="number" inputmode="decimal" min="1" max="${id==='towerSpacingInches'?240:120}" step="any" data-size="${esc(id)}" value="${esc(draft.measurements[id])}"></label>`).join('')}
  </div>`;
 }
 function mixMarkup(){
  const choices=view.inventory.filter(s=>s.packsOnHand>0);
  const rows=mix.map((item,k)=>{
   const packet=board.seeds.get(item.seedId);
   return `<div class="gm-card gm-mix"><div class="gm-row"><strong>${plant(packet)}${esc(name(packet))} · ${esc(packet.spacing||'?')}″</strong>${button('drop:'+k,'Remove','link')}</div>
     <div class="gm-line gm-amount">${button('dec:'+k,'−','outline')}<input aria-label="${esc(name(packet))} quantity" data-input="quantity:${k}" type="number" min="1" max="${board.indices.length}" inputmode="numeric" value="${item.quantity}">${button('inc:'+k,'+','outline')}
     <select aria-label="${esc(name(packet))} growth habit" data-input="habit:${k}">${['Any habit','Upright','Spreading','Trailing','Compact'].map(h=>option(h.toLowerCase(),h,item.habit)).join('')}</select></div>
     ${bright?`<select aria-label="${esc(name(packet))} light preference" data-input="light:${k}">${option('','Any side',item.light)+option('bright','Prefer bright side',item.light)+option('gentle','Away from bright side',item.light)}</select>`:''}</div>`;
  }).join('');
  return `<div class="gm-content"><h2>Fit a seed mix</h2><p>Choose plant counts from packets on hand. Wider plants go first. Upright plants favor upper levels, spreading and trailing plants favor lower ones.</p>
    ${measurementFields()}
    <label>Brightest side, if known<select data-input="bright">${option('','No preference',bright)+range(view.shape.pots).map(f=>option(board.face(f),'Face '+board.face(f),bright)).join('')}</select></label>
    ${rows}
    <label>Add a variety<select data-input="mixseed">${option('','Choose from Seed Vault…','')+choices.filter(s=>!mix.some(r=>r.seedId===s.seedId)).map(s=>option(s.seedId,name(s)+(s.spacing?' · '+s.spacing+'″':' · needs spacing'))).join('')}</select></label>
    ${choices.length?'':'<p>No packets marked on hand. Set the pack count in Seed Vault.</p>'}
    <p>${draft.add.length?'Already placed pots stay put. Counts here are additional plants. ':''}Checks spacing only. Review dates, support and growing conditions before planting.</p>
    <div class="gm-line">${button('go:profile','Profile','link')}${button('go:seeds','Seed Vault','link')}</div></div>
    <footer>${button('back','Back','outline')}${button('fit','Fit around my plants','primary',!mix.length)}</footer>`;
 }
 function spacingMarkup(){
  const {indices,filled,level,face,up,across}=board;
  const items=indices.filter(i=>filled.has(i)),warning=board.missing();
  const max=Math.max(5,...items.map(i=>filled.get(i).spacing||0)),margin=max/2+1;
  const w=(view.shape.pots-1)*across+margin*2,h=(view.shape.levels-1)*up+margin*2;
  const x=i=>margin+i%view.shape.pots*across,y=i=>margin+(view.shape.levels-level(i))*up;
  const dots=indices.map(i=>{
   const c=filled.get(i);
   if(!c)return `<circle cx="${x(i)}" cy="${y(i)}" r=".75" fill="#c2cfbd"/>`;
   const r=c.spacing/2,conflict=board.conflict(i,c.spacing)!==undefined;
   return `<g><title>${esc(board.label(i)+' '+name(c))}</title><circle cx="${x(i)}" cy="${y(i)}" r="${r}" fill="#deecd9" fill-opacity=".6" stroke="${conflict?'#ad3824':'#236146'}" stroke-width=".45" ${board.fixed.has(i)?'':'stroke-dasharray="1 .6"'}/><use href="${artwork(c)}" x="${x(i)-r*.86}" y="${y(i)-r*.86}" width="${r*1.72}" height="${r*1.72}"/></g>`;
  }).join('');
  const labels=range(view.shape.pots).map(i=>`<text x="${x(i)}" y="-1">${face(i)}</text>`).join('')+
    indices.filter(i=>i%view.shape.pots===0).map(i=>`<text x="-2" y="${y(i)+.8}">${level(i)}</text>`).join('');
  return `<div class="gm-content"><h2>Mature spacing</h2>${warning?`<p class="gm-warn">${esc(warning)}</p>${button('go:profile','Open Profile','soft')}${button('go:seeds','Open Seed Vault','link')}`:
    `<p>${up}″ between levels · ${across}″ between pots. Faces shown side by side. Rings show spacing, not predicted leaf shape.</p>
    <svg class="gm-scale" role="img" aria-label="Tower ${tower} spacing by level and pot" viewBox="-6 -5 ${w+7} ${h+6}"><g font-size="2.6" fill="#183f34" text-anchor="middle">${labels}</g>${dots}</svg>
    <p>Solid rings are kept or reserved. Dashes mark new plants. Red flags a spacing conflict.</p>
    ${groups(items,filled)}`}</div><footer>${button('back','Return to pots','primary')}</footer>`;
 }
 function groups(indices,source){
  const rows=new Map();
  for(const i of [...indices].sort((a,b)=>b-a)){
   const c=source.get(i),key=name(c);
   if(!rows.has(key))rows.set(key,{c,pots:[]});
   rows.get(key).pots.push(board.label(i));
  }
  return [...rows.values()].map(({c,pots})=>`<div class="gm-group">${plant(c)}<div><strong>${esc(name(c))} × ${pots.length}</strong><small>${pots.join(', ')}</small></div></div>`).join('');
 }
 function reviewMarkup(){
  const adding=draft.add.length,clearing=draft.remove.length;
  const collisions=draft.add.filter(a=>board.conflict(a.index,board.filled.get(a.index).spacing)!==undefined);
  const check=[...new Set(draft.add.map(a=>board.seeds.get(a.seedId)))].filter(s=>!s.eligible||s.timing.decision!=='plant_now'||!s.packsOnHand);
  return `<div class="gm-content"><h2>Review Tower ${tower}</h2><p>${counts()}. Only this tower changes.</p>
    ${kept().length?`<div class="gm-card"><h3>Staying in place · ${kept().length}</h3>${groups(kept(),board.growing)}</div>`:''}
    ${clearing?`<div class="gm-card gm-remove"><h3>Mark finished · ${clearing}</h3>${groups(draft.remove,board.growing)}</div>`:''}
    ${adding?`<div class="gm-card"><h3>New plants · ${adding}</h3>${groups(draft.add.map(a=>a.index),board.filled)}
     <label>Planting method<select data-input="method">${option('direct_sow','One seed per pot',draft.method)}${option('transplant','New seedlings from outside this notebook',draft.method)}</select></label>
     <label>Actual planting date<input type="date" data-input="date" max="${localDate()}" value="${esc(date)}"></label>
     ${view.nursery?.length?'<small>Moving seedlings already in My Crops? Open the nursery and choose Move to tower.</small>'+button('go:nursery','Open nursery plantings','link'):'<small>Packet counts stay unchanged.</small>'}</div>
     ${board.missing()?`<p class="gm-warn">Spacing unverified. ${esc(board.missing())}</p>`:''}
     ${collisions.length?`<p class="gm-warn">Spacing conflict at ${collisions.map(a=>board.label(a.index)).join(', ')}. Return to Plant to adjust, or record only what you actually planted.</p>`:''}
     ${check.map(s=>`<p class="gm-warn">${esc(name(s))} · ${esc([!s.packsOnHand?'No packets marked on hand.':'',...s.issues,s.timing.decision==='wait'?s.timing.reason:''].filter(Boolean).join(' '))}</p>`).join('')}`:''}
    <div class="gm-card"><h3>Planning for later?</h3><p>Save this layout to open on another device. No plants change. Set the actual date when you record the work.</p>${button('save','Save shared draft','soft')}</div>
    <label class="gm-check"><input type="checkbox" data-input="confirm"><span>${clearing?'I removed the listed plants. ':''}${adding?'I planted the new pots and checked spacing, timing and conditions.':''}</span></label>
    </div><footer>${button('step:1','Edit','outline')}${button('record',adding?'Record turnover':'Record removal','primary',true)}</footer>`;
 }
 function historyMarkup(){
  if(!notes)return 'Loading recent notes…';
  const rows=notes.filter(n=>!tower||String(n.cropsGrowing||'').split(' · ')[0]==='Tower '+tower).sort((a,b)=>String(b.takenAt).localeCompare(String(a.takenAt))).slice(0,4);
  return rows.map(n=>`<div class="gm-card"><small>${esc(n.takenAt?.slice(0,10))} · ${esc(n.cropsGrowing)}</small>${esc(n.plantResponse||n.note||n.plantCondition)}</div>`).join('')||'No field notes here yet.';
 }
 function notesMarkup(){
  return `<div class="gm-content"><h2>Quick note${tower?' · Tower '+tower:''}</h2>
    <div class="gm-line">${['Plant','Pest','Equipment'].map(type=>button('type:'+type,type,note.type===type?'primary':'soft')).join('')}</div>
    ${tower?`<label>Where?<select data-input="where">${option('','Whole tower',note.where)+[...board.indices].reverse().map(i=>{
     const owner=board.growing.get(i);return option(board.label(i),board.label(i)+(owner?' · '+name(owner):''),note.where);
    }).join('')}</select></label>`:''}
    <label>Condition<select data-input="condition">${option('','Choose if useful',note.condition)+['Looks good','Watch closely','Stressed','Pest or disease concern','Harvest ready','Recovering'].map(c=>option(c,c,note.condition)).join('')}</select></label>
    <label>What did you notice?<textarea rows="3" data-input="detail" maxlength="850" placeholder="${note.type==='Pest'?'Aphids under the leaves…':note.type==='Equipment'?'Pump flow, tank level, cleaning…':'New leaves, roots, color…'}">${esc(note.detail)}</textarea></label>
    <h3>Last checks</h3><div class="gm-history">${historyMarkup()}</div>${button('go:log','Open Grow Journal','link')}</div>
    <footer>${button('back','Back','outline')}${button('post','Save note','primary')}</footer>`;
 }

 function render(text='',preserve=false){
  const top=screen.scrollTop,focus=dialog.ownerDocument.activeElement?.dataset?.gm;
  const previous=lookup('.gm-board'),offset=previous?.getBoundingClientRect().top,left=previous?.scrollLeft;
  const current=panel==='note'?notesMarkup():!view.shape?`<div class="gm-content"><h2>Set up your towers</h2><p>Enter tower count and levels in My Crops first.</p>${button('go:crops','Open My tower map','primary')}${button('note','Quick note','soft')}</div>`:
    panel==='mix'?mixMarkup():panel==='spacing'?spacingMarkup():
    panel==='receipt'?`<div class="gm-content"><h2>Tower ${tower} recorded</h2><p>${esc(receipt.summary)}</p><p>My Crops is updated. Kept plants retain their dates and stages.</p>
      ${button('go:list','See plants in My Crops','primary')} ${button('back','Continue in this tower','soft')}
      <details><summary>Undo this turnover</summary><p>Restore the previous records. This only changes the notebook.</p>${button('revert','Restore previous records','danger')}</details></div>`:
    step===2?reviewMarkup():work();
  screen.innerHTML=(view.shape?nav():'')+current;
  if(preserve&&focus)Array.from(screen.querySelectorAll('[data-gm]')).find(b=>b.dataset.gm===focus)?.focus({preventScroll:true});
  screen.scrollTop=preserve?top:0;
  const currentBoard=lookup('.gm-board');
  if(preserve&&previous&&currentBoard){
   currentBoard.scrollLeft=left;
   if(top>0)screen.scrollTop+=currentBoard.getBoundingClientRect().top-offset;
  }
  notify(text||(!storageOK?'Tab storage unavailable. Save a shared draft before closing.':''));
 }
 // Choose a pot before choosing a seed. Keep the return position even for
 // tall towers and wider, horizontally scrolling maps.
 function pickPot(index){
  focused=index;
  if(board.fixed.has(index)){
   const why=board.reserved.has(index)?'Reserved in My tower map.':'This plant stays. To replace it, mark it for clearing in Keep.';
   render(board.label(index)+' · '+name(board.fixed.get(index))+'. '+why,true);return;
  }
  const current=draft.add.find(a=>a.index===index);
  const space=gardenBoard(measuredView(view,draft.measurements),tower,draft.remove,draft.add.filter(a=>a.index!==index));
  picker={index,current,space,top:screen.scrollTop,left:lookup('.gm-board').scrollLeft,
   query:'',sort:load('seedSort')||'crop',filter:'all',operation:crypto.randomUUID()};
  showPicker();
 }
 function leavePicker(text=''){
  const {index,top,left}=picker;
  picker=null;focused=index;render(text);
  screen.scrollTop=top;
  lookup('.gm-board').scrollLeft=left;
  lookup('[data-gm="pot:'+index+'"]').focus({preventScroll:true});
 }
 function rememberSeed(id){
  lastSeed=id;
  store('repeatSeed',id);
 }
 function repeatMarkup(){
  const {current,index,space}=picker;
  const seed=space.seeds.get(lastSeed);
  if(!seed||current)return '';
  const conflict=space.conflict(index,seed.spacing);
  const why=conflict!==undefined?'Too close to '+space.filled.get(conflict).crop:
   seed.packsOnHand===0?'Out of stock':!seed.spacing||space.missing()?'Check spacing':'';
  const variety=[name(seed),seed.record?.source].filter(Boolean).join(' · ');
  return button('repeat',`${plant(seed)}<span>Repeat last seed<small>${esc(variety)}</small></span>${why?`<small>${esc(why)}</small>`:'<b aria-hidden="true">↻</b>'}`,'gm-repeat',conflict!==undefined||seed.packsOnHand===0);
 }
 function showPicker(){
  const {index,current,sort,query}=picker;
  const selected=current&&board.seeds.get(current.seedId);
  screen.innerHTML=`<div class="gm-content gm-picker">
    <div class="gm-row"><div><small>Tower ${tower} · Pot ${board.label(index)}</small><h2 tabindex="-1">${current?'Change seed':'Choose a seed'}</h2></div>${button('newseed','+ Add new seed','soft')}</div>
    ${selected?`<div class="gm-row gm-staged"><span>${plant(selected)} ${esc(name(selected))}</span>${button('unpick','Remove','danger')}</div>`:''}
    ${repeatMarkup()}
    <input type="search" data-input="findseed" aria-label="Search Seed Vault" value="${esc(query)}" placeholder="Search crop, variety or source" autocomplete="off">
    <div class="gm-line"><select aria-label="Filter seeds" data-input="seedfilter">${[['all','All seeds'],['stock','On hand'],['fit','Fits here']].map(([v,s])=>option(v,s,picker.filter)).join('')}</select>
    <select aria-label="Sort seeds" data-input="seedsort">${[['crop','Crop A–Z'],['variety','Variety A–Z'],['recent','Newest first'],['spacing','Smallest first']].map(([v,s])=>option(v,s,sort)).join('')}</select></div>
    <div class="gm-results"></div>
   </div><footer>${button('cancelpick','Back to tower','outline')}<small>Choose a seed to add it to your draft.</small></footer>`;
  screen.scrollTop=0;notify('');pickerResults();
  lookup('.gm-picker h2').focus({preventScroll:true});
 }
 function pickerResults(){
  const {index,space,query,filter,sort}=picker;
  const search=query.trim().toLowerCase().split(/\s+/);
  const complete=!space.missing();
  const rows=[];
  for(const [id,seed] of space.seeds){
   const source=seed.record?.source||'';
   const words=[seed.crop,seed.variety,source].join(' ').toLowerCase();
   if(!search.every(word=>words.includes(word)))continue;
   const neighbor=space.conflict(index,seed.spacing);
   const fits=complete&&seed.spacing>0&&neighbor===undefined;
   if(filter==='stock'&&!(seed.packsOnHand>0)||filter==='fit'&&!fits)continue;
   rows.push({id,seed,source,neighbor,fits});
  }
  const byName=(a,b)=>name(a.seed).localeCompare(name(b.seed),undefined,{numeric:true,sensitivity:'base'});
  rows.sort((a,b)=>{
   if(sort==='variety')return (a.seed.variety||a.seed.crop).localeCompare(b.seed.variety||b.seed.crop)||byName(a,b);
   if(sort==='recent')return (b.seed.record.createdAt||'').localeCompare(a.seed.record.createdAt||'')||byName(a,b);
   if(sort==='spacing')return (a.seed.spacing||Infinity)-(b.seed.spacing||Infinity)||byName(a,b);
   return byName(a,b);
  });
  const leaf=({id,seed,source,neighbor,fits})=>{
   const stock=seed.packsOnHand==null?'Count unknown':seed.packsOnHand===0?'Out of stock':seed.packsOnHand===1?'1 pack':seed.packsOnHand+' packs';
   const warning=neighbor!==undefined?'Crowds '+space.filled.get(neighbor).crop+' at T'+(Math.floor(neighbor/space.indices.length)+1)+' '+space.label(neighbor):fits?'Fits here':'Check spacing';
   const detail=[source,stock,seed.spacing?seed.spacing+'″':''].filter(Boolean).join(' · ');
   return `<button type="button" class="gm-choice" data-gm="pick:${esc(id)}" ${neighbor!==undefined?'disabled':''}>${plant(seed)}<span>${esc(name(seed))}<small>${esc(detail)}</small></span><small class="${fits?'gm-fits':'gm-check-space'}">${esc(warning)}</small></button>`;
  };
  let html='';
  if(sort==='crop'&&!query.trim()){
   const groups=new Map();
   for(const row of rows){
    const key=row.seed.crop.trim().toLowerCase();
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
   }
   for(const group of groups.values()){
    const first=group[0].seed;
    html+=group.length===1?leaf(group[0]):`<details class="gm-family"><summary>${plant(first)} ${esc(first.crop)} <small>${group.length} choices</small></summary>${group.map(leaf).join('')}</details>`;
   }
  }else html=rows.map(leaf).join('');
  const empty=!view.inventory.length?'Your Seed Vault is empty. Add your first seed above.':filter==='fit'&&!complete?'Complete the spacing measurements to check what fits.':'No matches. Try another search or add a new seed.';
  lookup('.gm-results').innerHTML=`<small role="status">Seed Vault · ${rows.length} ${rows.length===1?'choice':'choices'}</small>`+(html||`<p class="gm-help">${empty}</p>`);
 }
 function chooseSeed(id,saved=''){
  const {index,current,space}=picker;
  if(id){
   const seed=board.seeds.get(id);
   if(!seed||board.fixed.has(index))return;
   if(space.conflict(index,seed.spacing)!==undefined){
    if(saved)leavePicker(saved+' Spacing conflict. Choose another pot.');
    else notify('That seed needs more room.');return;
   }
   brush=id;rememberSeed(id);
  }
  if(id!==current?.seedId){
   edit(()=>{
    draft.add=draft.add.filter(a=>a.index!==index);
    if(id)draft.add.push({index,seedId:id});
   });
  }
  step=1;
  const label=space.label(index);
  const warning=id&&(!board.seeds.get(id).spacing||space.missing())?' Check spacing.':'';
  leavePicker(saved+(id?label+' · '+name(board.seeds.get(id))+' in draft.'+warning:'Draft choice removed from '+label+'.'));
 }
 function newSeed(){
  const address=board.label(picker.index);
  screen.innerHTML=`<form id="gm-new-packet" class="gm-content gm-picker">
    <div class="gm-row"><div><small>Tower ${tower} · Pot ${address}</small><h2>Add a new seed</h2></div><span class="gm-preview"></span></div>
    <label>Crop<input name="crop" required maxlength="80" placeholder="Lettuce" value="${esc(picker.query.trim().slice(0,80))}"></label>
    <label>Variety (optional)<input name="variety" maxlength="120" placeholder="Little Gem"></label>
    <label>Mature spacing in inches (optional)<input name="spacing" type="number" inputmode="decimal" min="1" max="120" step="any" placeholder="From the seed packet"></label>
    <label>Packets on hand<input name="packs" type="number" inputmode="numeric" min="1" max="999" step="1" value="1" required></label>
    <label>Source (optional)<input name="source" maxlength="160" placeholder="Brand or supplier"></label>
    <p class="gm-help">Saves the seed to your Vault now. Only the choice for ${address} goes into your planting draft.</p>
   </form><footer>${button('cancelnew','Back','outline')}<button class="primary" type="submit" form="gm-new-packet">Save &amp; use in ${address}</button></footer>`;
  screen.scrollTop=0;notify('');
  const form=lookup('#gm-new-packet');
  const preview=()=>{
   lookup('.gm-preview').innerHTML=plant({crop:form.elements.crop.value,variety:form.elements.variety.value});
  };
  form.elements.crop.oninput=form.elements.variety.oninput=preview;
  preview();
  form.onsubmit=e=>{e.preventDefault();void savePacket(form);};
  form.elements.crop.focus({preventScroll:true});
 }
 async function savePacket(form){
  if(busy||!same()||!picker)return;
  const f=form.elements,seed={crop:f.crop.value.trim(),variety:f.variety.value.trim(),source:f.source.value.trim(),
   packsOnHand:f.packs.valueAsNumber,plantSpacingInches:f.spacing.value?f.spacing.valueAsNumber:null};
  if(!seed.crop){notify('Enter a crop name.');f.crop.focus();return;}
  if(picker.space.conflict(picker.index,seed.plantSpacingInches)!==undefined){
   notify('This seed would crowd another plant. Choose a different pot.');return;
  }
  const started=generation,prior=version();
  busy=true;screen.inert=true;notify('Saving seed…');
  try{
   const result=await request(base()+'/tower-plan/vault-seed',{method:'POST',body:JSON.stringify({...prior,seed,operationId:picker.operation})});
   if(started!==generation||!same())return;
   if(!result.view?.inventory.some(s=>s.seedId===result.seedId))throw Error('Missing saved packet');
   view=result.view;
   if(!result.reused){
    for(let t=1;t<=view.shape.towers;t++){
     const d=load(t);
     if(d?.fingerprint===prior.fingerprint&&d.baseRevision===prior.baseRevision)store(t,{...d,...version()});
    }
   }
   redraw();
   chooseSeed(result.seedId,result.reused?'Used existing seed. ':'Saved to Seed Vault. ');
   try{await refresh();}catch{if(started===generation)notify('Seed saved. Refresh the notebook to see it in your Vault.');}
  }catch(e){
   if(started!==generation||!same())return;
   notify(e.status?e.message:'Save unconfirmed. Check your connection and try again.');
  }finally{if(started===generation){busy=false;screen.inert=false;}}
 }
 function fillOpen(indices){
  if(!brush){notify('Choose a variety in Seed Vault.');return;}
  const seed=board.seeds.get(brush),picks=[];
  const missing=board.missing()||!seed.spacing;
  for(const i of indices){
   if(board.filled.has(i))continue;
   if(board.conflict(i,seed.spacing)!==undefined)continue;
   picks.push({index:i,seedId:brush});board.filled.set(i,seed);
  }
  if(picks.length){edit(()=>draft.add.push(...picks));rememberSeed(brush);}
  render(picks.length?(missing?'Manual choice. Check spacing in the garden.':`${picks.length} added. Kept and reserved pots were skipped.`):'No open pots fit that selection.',true);
 }
 function toggle(indices,mode){
  const planted=indices.filter(i=>board.growing.has(i));
  if(!planted.length){notify('No current plants on this level.');return;}
  const clear=mode==='clear'||(mode!=='keep'&&planted.some(i=>!draft.remove.includes(i)));
  const bumped=clear?[]:draft.add.filter(a=>planted.includes(a.index));
  edit(()=>{
   draft.remove=clear?[...new Set([...draft.remove,...planted])]:draft.remove.filter(i=>!planted.includes(i));
   if(!clear)draft.add=draft.add.filter(a=>!planted.includes(a.index));
  });
  render(bumped.length?'New placements were removed to protect the plants staying.':mode==='clear'?'Tap the plants you’re keeping. Nothing has been saved.':'',true);
 }
 function fit(){
  const measurements={...draft.measurements};
  for(const field of screen.querySelectorAll('input[data-size]')){
   if(!field.value||!field.checkValidity()){notify('Enter the missing spacing in inches.');field.focus();return;}
   measurements[field.dataset.size]=Number(field.value);
  }
  const result=fitMix(measuredView(view,measurements),tower,draft.remove,draft.add,mix,bright);
  if(result.error){notify(result.error);return;}
  edit(()=>{draft.measurements=measurements;draft.add.push(...result.placements);});
  if(new Set(result.placements.map(a=>a.seedId)).size===1)rememberSeed(result.placements[0].seedId);
  const left=result.unplaced.map(x=>x.quantity+' '+name(x.seed)).join(', ');
  panel='';focused=null;mix=[];
  render(`${result.placements.length} pots added.${left?' No room for '+left+'.':''}`);
 }
 function saveNoteDraft(){store('note'+tower,note);}
 dialog.addEventListener('input',e=>{
  const [action]=e.target.dataset.input?.split(':')||[];
  if(action==='findseed'&&picker){picker.query=e.target.value;pickerResults();}
  if(action==='detail'){note.detail=e.target.value;saveNoteDraft();}
  if(e.target.dataset.size){
   if(e.target.value&&e.target.checkValidity())draft.measurements[e.target.dataset.size]=Number(e.target.value);
   else delete draft.measurements[e.target.dataset.size];
   redraw();
  }
 });
 dialog.onchange=e=>{
  const [action,k]=e.target.dataset.input?.split(':')||[];
  const v=e.target.value;
  if(busy||!same())return;
  switch(action){
   case 'seedfilter':picker.filter=v;pickerResults();break;
   case 'seedsort':picker.sort=v;store('seedSort',v);pickerResults();break;
   case 'tower':{
    const noting=panel==='note';
    const status=loadTower(+v);store('last',tower);
    if(noting)panel='note';
    render(status);break;
   }
   case 'brush':brush=v;focused=null;render('',true);break;
   case 'bright':bright=v;render('',true);break;
   case 'mixseed':if(v){mix.push({seedId:v,quantity:1,habit:'any habit',light:''});render('',true);}break;
   case 'quantity':mix[k].quantity=Number(v);break;
   case 'habit':case 'light':mix[k][action]=v;break;
   case 'method':edit(()=>draft.method=v);lookup('[data-input=confirm]').checked=false;lookup('[data-gm=record]').disabled=true;break;
   case 'date':date=v;lookup('[data-input=confirm]').checked=false;lookup('[data-gm=record]').disabled=true;break;
   case 'confirm':lookup('[data-gm=record]').disabled=!e.target.checked;break;
   case 'where':case 'condition':note[action]=v;saveNoteDraft();break;
  }
 };
 async function send(action){
  if(busy||!same())return;
  const started=generation;
  let endpoint='/tower-plan/turnover-draft',body,description='';
  if(action==='post'){
   if(!note.detail.trim()&&!note.condition){notify('Add a condition or a short observation first.');return;}
   const pot=note.where&&board?.indices.find(i=>board.label(i)===note.where);
   const crop=note.where&&board.growing.get(pot);
   const place=[tower?'Tower '+tower:'Garden',note.where,crop?name(crop):''].filter(Boolean).join(' · ');
   const detail=note.detail.trim()||note.condition;
   endpoint='/readings';
   body={idempotencyKey:note.id,reading:{cropsGrowing:place,plantResponse:note.type+' · '+detail,plantCondition:note.type==='Equipment'?'':note.condition,issuePressure:note.type==='Pest'?detail.slice(0,120):'',takenAt:localDate()}};
  }else if(action==='revert'){
   endpoint='/tower-plan/undo';body={...version(),undoId:receipt.undoId};
  }else{
   if(!changed()&&action!=='discard')return;
   body={...version(),tower,remove:draft.remove,add:draft.add,method:draft.method};
   if(action==='discard')body.discard=true;
   if(action==='save')body.measurements=draft.measurements;
   if(action==='record'){
    if(!lookup('[data-input=confirm]')?.checked)return;
    if(draft.add.length&&(!date||date>localDate())){notify('Check the planting date. Choose today or earlier.');return;}
    endpoint='/tower-plan/turnover';
    description=`${kept().length} kept · ${draft.remove.length} finished · ${draft.add.length} planted`;
    draft.operationId||=crypto.randomUUID();
    Object.assign(body,{operationId:draft.operationId,confirm:true,conditionsConfirmed:true,removalsConfirmed:true,date,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone});
   }
  }
  busy=true;screen.inert=true;notify('Saving…');
  try{
   const result=await request(base()+endpoint,{method:'POST',body:JSON.stringify(body)});
   if(started!==generation||!same())return;
   if(action==='post'){
    if(result.status!=='saved')throw Error('Note save was not confirmed.');
    notes=[...(notes||[]).filter(n=>n.id!==result.reading.id),result.reading];
    note=defaultNote();store('note'+tower,null);render('Note saved in Grow Journal.');
   }else{
    if(!result.plan?.revision)throw Error('Tower save was not confirmed.');
    view=result;store(tower,null);loadTower(tower);
    if(action==='record'){
     receipt={summary:description,undoId:result.undoId};panel='receipt';render();
    }else if(action==='save'){
     render('Draft saved. Your plants will update when you record the work.');
    }else render(action==='discard'?'Shared draft discarded.':'Previous records restored.');
   }
   try{await refresh();}catch{if(started===generation)notify('Saved. Reopen the notebook to refresh it.');}
  }catch(e){
   if(started!==generation||!same())return;
   if(e.status===409){
    screen.innerHTML=`<div class="gm-content"><h2>Check the latest map</h2><p>${esc(e.message)}</p>${button('retry','Reload tower','primary')}</div>`;
    notify('Changes were not applied. Review the current pots before editing.');
   }else notify(e.status?e.message:'Save unconfirmed. Check your connection and retry the same save.');
  }finally{if(started===generation){busy=false;screen.inert=false;}}
 }
 dialog.onclick=e=>{
  const target=e.target.closest('[data-gm]');
  if(busy||!target||!same())return;
  const [action,arg]=target.dataset.gm.split(':');
  switch(action){
   case 'cancelpick':leavePicker();break;
   case 'repeat':if(lastSeed)chooseSeed(lastSeed);break;
   case 'pick':chooseSeed(arg);break;
   case 'unpick':chooseSeed(null);break;
   case 'newseed':newSeed();break;
   case 'cancelnew':showPicker();break;
   case 'close':close();break;
   case 'retry':close();open();break;
   case 'go':close();navigate(['list','nursery'].includes(arg)?'crops':arg);if(['list','nursery'].includes(arg))window.HydroPipNotebookOrganization?.showList(arg==='nursery'?'nursery_for_hydropip':undefined);break;
   case 'step':step=+arg;panel='';focused=null;render();break;
   case 'back':panel='';focused=null;render();break;
   case 'note':
    if(focused!==null&&board&&!note.detail&&!note.condition){note.where=board.label(focused);saveNoteDraft();}
    panel=action;render();break;
   case 'mix':case 'spacing':panel=action;render();break;
   case 'type':note.type=arg;saveNoteDraft();render('',true);break;
   case 'keep':case 'clear':focused=null;toggle(board.indices,action);break;
   case 'pot':{
    focused=+arg;
    if(step===0&&board.growing.has(focused))toggle([focused]);
    else pickPot(focused);
    break;
   }
   case 'level':case 'fill':{
    focused=null;
    const group=action==='fill'?board.indices:board.indices.filter(i=>board.level(i)===+arg);
    if(step===0)toggle(group);else fillOpen(group);
    break;
   }
   case 'dec':case 'inc':mix[arg].quantity=Math.max(1,Math.min(board.indices.length,mix[arg].quantity+(action==='inc'?1:-1)));render('',true);break;
   case 'drop':mix.splice(+arg,1);render('',true);break;
   case 'fit':fit();break;
   case 'undo':if(undo){draft=undo;undo=null;store(tower,changed()?{...draft,...version()}:null);redraw();focused=null;render('Last edit undone.',true);}break;
   case 'save':case 'record':case 'post':case 'revert':void send(action);break;
   case 'reset':{
    const previous=draft;
    store(tower,null);loadTower(tower);undo=previous;
    render(shared()?'Edits reset. Check the shared draft.':'Edits reset. Current plants are unchanged.');break;
   }
   case 'discard':panel='discard';screen.innerHTML=`<div class="gm-content"><h2>Discard the Tower ${tower} draft?</h2><p>Removes the draft from all devices and clears this edit. Current plants stay unchanged.</p>${button('back','Cancel','outline')}${button('delete','Discard draft','danger')}</div>`;break;
   case 'delete':void send('discard');break;
  }
 };
 return {openPlanting:()=>open(false,true)};
}
