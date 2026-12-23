export function initGardenField({request,context,refresh}) {
 const dialog=document.createElement('dialog');dialog.className='garden-field';dialog.setAttribute('aria-labelledby','gardenFieldTitle');
 dialog.innerHTML='<header><div><small>YOUR GARDEN NOTEBOOK</small><h2 id="gardenFieldTitle">Let’s plant a level</h2></div><button type="button" data-field-close aria-label="Close planting screen">Close</button></header><p data-field-garden></p><div class="field-tally" data-field-tally>Ready when you are.</div><p>Tap a level, choose your crop, and record it when it’s planted. Or tell Pip what you’re planting.</p><button type="button" data-field-talk>Talk to Pip</button><div data-field-map aria-label="Tower planting diagram"></div><form data-field-form><label>What are you planting?<select name="seedId" required></select></label><label>Seeds or seedlings?<select name="method" required><option value="">Choose one</option><option value="transplant">Seedlings I’m transplanting</option><option value="direct_sow">Seeds I’m sowing directly</option></select></label><label>Planting date<input type="date" name="date" required></label><button type="submit">Review this level</button></form><section data-field-review hidden></section><p role="status" data-field-status></p>';
 document.body.append(dialog);const el=n=>dialog.querySelector('[data-field-'+n+']'),form=el('form');
 el('talk').hidden=!window.HydroPipVoiceAvailable;
 document.addEventListener('hydropip:voice-availability',event=>{el('talk').hidden=!event.detail;});
 const voiceStatus=document.createElement('p');voiceStatus.setAttribute('role','status');el('talk').after(voiceStatus);let voiceActive=false;
 document.addEventListener('hydropip:voice-state',event=>{voiceActive=event.detail.active;voiceStatus.textContent=event.detail.label;el('talk').textContent=voiceActive?'End conversation':'Talk to Pip';});
 let scope,view,tower=1,level=null,review=null,busy=false,version=0,tally=new Map();
 const same=()=>scope&&scope.memberId===context().memberId&&scope.projectId===context().projectId;
 const path=()=>'/api/pip/projects/'+encodeURIComponent(scope.projectId)+'/tower-plan';
 const message=text=>{el('status').textContent=text;};
 function close(){if(busy)return;version++;dialog.close();scope=null;review=null;}
 function celebrate(){const count=[...tally.values()].reduce((sum,n)=>sum+n.quantity,0),levels=[...tally.values()].reduce((sum,n)=>sum+n.levels,0);el('tally').textContent=count?`${count} plants recorded this visit · ${levels} ${levels===1?'level':'levels'}`:'Ready when you are.';}
 function draw(){
  const map=el('map');map.replaceChildren();if(!view?.shape){map.textContent='Set up your towers in My Crops to start.';return;}
  const nav=document.createElement('div');nav.className='field-tower-nav';
  for(let t=1;t<=view.shape.towers;t++){const button=document.createElement('button');button.type='button';button.textContent='Tower '+t;button.setAttribute('aria-pressed',String(t===tower));button.onclick=()=>{tower=t;level=null;review=null;el('review').hidden=true;draw();};nav.append(button);}map.append(nav);
  const column=document.createElement('div');column.className='field-tower';
  for(let l=view.shape.levels;l>=1;l--){const slots=view.plan?.slots.filter(s=>s.tower===tower&&s.level===l)||[],plants=(view.existing||[]).filter(c=>(c.positions||[]).some(i=>Math.floor(i/(view.shape.levels*view.shape.pots))+1===tower&&Math.floor(i/view.shape.pots)%view.shape.levels+1===l));
   const button=document.createElement('button');button.type='button';const names=[...new Set(plants.map(c=>c.crop))];const number=slots.filter(s=>s.status==='growing').length;
   button.textContent='Level '+l+' · '+(names.length?names.join(', ')+' · planted':'Ready to plant');button.dataset.planted=String(number>0||plants.length>0);button.setAttribute('aria-pressed',String(level===l));button.onclick=()=>{level=l;review=null;el('review').hidden=true;draw();message('Tower '+tower+', level '+level+' selected.');};column.append(button);
  }map.append(column);el('form').querySelector('button').disabled=!level;
 }
 async function open(){
  if(dialog.open)return;scope={...context()};if(!scope.memberId||!scope.projectId)return;
  const started=++version;tally=new Map();tower=1;level=null;review=null;el('review').hidden=true;celebrate();el('garden').textContent=scope.title;dialog.showModal();message('Opening your towers…');
  try{const result=await request(path());if(started!==version||!same())return;view=result;draw();form.elements.seedId.replaceChildren(new Option('Choose a crop…',''));for(const seed of result.inventory)form.elements.seedId.add(new Option(seed.crop+(seed.variety?' · '+seed.variety:''),seed.seedId));form.elements.method.value='';const now=new Date();form.elements.date.value=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');form.elements.date.max=form.elements.date.value;message('Choose the level you’re working on.');}catch(error){message(error.message);}
 }
 function present(value){review=value;const reset=value.kind==='tower_reset';tower=reset?value.input.keep.tower:value.input.tower;level=reset?value.input.keep.level:value.input.level;draw();const box=el('review');box.hidden=false;box.replaceChildren();const title=document.createElement('h3');title.textContent=reset?'Review all tower changes':'Ready to record?';const copy=document.createElement('p');copy.textContent=value.readback;const note=document.createElement('p');note.textContent=reset?'Confirm the other plants have been removed and the new planting is complete. The listed plants will stay in place.':'Confirm these pots are planted and their growing conditions are suitable.';const save=document.createElement('button');save.type='button';save.textContent=reset?'Confirm this tower reset':'Yes, record this planting';save.onclick=saveReview;box.append(title,copy,note,save);message('Check every change. Nothing has been saved yet.');}
 async function saveReview(){
  if(busy||!review||!same())return;const value=review,started=version;busy=true;dialog.querySelectorAll('button,input,select').forEach(n=>{if(n!==el('talk'))n.disabled=true;});message('Recording your planting…');
  try{const result=await request(path()+(value.kind==='tower_reset'?'/reset-plant':'/field-plant'),{method:'POST',body:JSON.stringify({...value.input,operationId:value.operationId,confirm:true,conditionsConfirmed:true,resetConfirmed:value.kind==='tower_reset'})});if(started!==version||!same())return;recorded(value,result);try{await refresh(scope.projectId);}catch{message('Planting saved. Reopen My Crops to refresh its display.');}}
  catch(error){message(error.message+' Nothing else will be sent automatically. Review the level again before retrying.');review=null;el('review').hidden=true;}
  finally{busy=false;dialog.querySelectorAll('button,input,select').forEach(n=>n.disabled=false);draw();}
 }
 function recorded(value,result){if(!same()||value.projectId!==scope.projectId)return;view=result;tally.set(value.operationId,{quantity:value.quantity,levels:value.kind==='tower_reset'?value.shape.towers*value.shape.levels:1});celebrate();review=null;level=null;el('review').hidden=true;draw();message(value.kind==='tower_reset'?'Tower reset saved. The plants you kept are unchanged.':'Level planted. Nice work! Which level is next?');dialog.scrollTop=0;el('tally').classList.remove('field-pop');void el('tally').offsetWidth;el('tally').classList.add('field-pop');}
 form.onsubmit=async event=>{event.preventDefault();if(busy||!same()||!level)return;busy=true;const started=version;message('Checking this level…');try{const result=await request(path()+'/field-review',{method:'POST',body:JSON.stringify({tower,level,seedId:form.elements.seedId.value,method:form.elements.method.value,date:form.elements.date.value,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone})});if(started===version&&same())present({...result.review,operationId:crypto.randomUUID()});}catch(error){message(error.message);}finally{busy=false;}};
 el('close').onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
 form.addEventListener('change',()=>{review=null;el('review').hidden=true;});
 el('talk').onclick=()=>document.dispatchEvent(new CustomEvent(voiceActive?'hydropip:voice-stop':'hydropip:voice-start'));
 document.addEventListener('hydropip:field-open',()=>void open());
 document.addEventListener('hydropip:field-review',async event=>{const value=event.detail;if(value.projectId!==context().projectId)return;await open();if(same())present(value);});
 document.addEventListener('hydropip:field-saved',event=>{if(dialog.open)recorded(event.detail.review,event.detail.result);});
 setInterval(()=>{if(scope&&!same()){busy=false;close();}},250);
 return {open};
}
