(function(){
  'use strict';
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
  const locationLabel={hydropip_tower:'HydroPip towers',nursery_for_hydropip:'Seedlings for this grow',raised_bed:'Raised bed',finished:'Finished'};
  const stageLabel={sown:'Sown',germinating:'Germinating',sprouted:'Seedling',growing:'Growing',harvest_ready:'Ready to harvest',harvesting:'Harvesting',harvested:'Harvested',failed:'Failed',finished:'Finished',scheduled:'Scheduled'};
  const isPast=s=>s.plantingLocation==='finished'||['harvested','failed','finished'].includes(s.status);
  let records=[],scope,profile={},callbacks={},initialized=false,dialog,receipt;
  const localDay=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
  const checkLabel=s=>!isPast(s)&&s.nextBedCheck?(s.nextBedCheck<=localDay()?'Bed check due · ':'Check for bed move · ')+s.nextBedCheck:'';
  const cropName=s=>[s.crop,s.variety].filter(Boolean).join(' · ');
  const act=(label,fn)=>{const b=el('button',label,'btn');b.type='button';b.onclick=fn;return b};
  function addresses(indices,p=profile){
    const levels=Number(p?.levelsPerTower),pots=Number(p?.potsPerLevel)||4;
    if(!levels)return indices.length+' mapped pots';
    const groups=new Map();
    for(const i of [...indices].sort((a,b)=>a-b)){
      const key='Tower '+(Math.floor(i/(levels*pots))+1)+', level '+(Math.floor(i/pots)%levels+1);
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(String.fromCharCode(65+i%pots));
    }
    return [...groups].map(([place,letters])=>place+' · '+(letters.length===1?'pot ':'pots ')+letters.join(', ')).join('; ');
  }
  function place(item){
    if(item.plantingLocation==='raised_bed')return item.bedName||'Garden bed';
    if(item.plantingLocation==='hydropip_tower')return item.towerPositions?.length?addresses(item.towerPositions):'Tower · location needed';
    return locationLabel[item.plantingLocation]||item.plantingLocation;
  }
  function showList(location){
    const locationFilter=document.querySelector('#proCropLocation');if(locationFilter){locationFilter.value=location||'';document.querySelector('#proCropFilter').value='current';document.querySelector('#proCropSearch').value='';draw();}
    const box=document.querySelector('#towerPlanner');if(box)box.open=false;
    document.querySelector('#proCropList')?.scrollIntoView({block:'nearest'});
  }
  function success(note,result){
    receipt.replaceChildren(el('span',note));
    if(result?.undoId)receipt.append(act('Undo this change',async e=>{
      e.currentTarget.disabled=true;
      try{const undone=await window.HydroPipTowerPlanner.undoCare(result,result.undoId);if(undone)receipt.textContent='Previous planting records restored.';}
      catch(error){receipt.textContent=error.message;}
    }));
    receipt.focus({preventScroll:true});
  }
  async function managePlanting(id,initialPositions=[]){
    const item=records.find(s=>s.id===id&&!isPast(s));if(!item)return;
    const ownScope=scope,planner=window.HydroPipTowerPlanner;
    const form=el('form'),title=el('h2','Manage '+cropName(item)),where=el('p',place(item));
    const status=el('p','Loading planting…');status.setAttribute('role','status');
    const close=act('Close',()=>dialog.close());
    dialog.replaceChildren(title,where,form,status,close);dialog.showModal();
    const current=()=>dialog.open&&scope===ownScope&&form.isConnected;
    let guard;try{guard=await planner.careVersion()}catch(e){if(current())status.textContent=e.message;return}
    if(!current())return;
    const pots=item.towerPositions||[],checks=[];
    if(pots.length){
      const field=el('fieldset'),legend=el('legend','Which pots?');field.append(legend);
      field.append(act('Select all '+pots.length+' pots',()=>{checks.forEach(c=>c.checked=true);describe();}));
      for(const i of pots){
        const label=el('label'),c=el('input');c.type='checkbox';c.value=i;c.checked=initialPositions.includes(i);checks.push(c);
        label.append(c,document.createTextNode(addresses([i],{levelsPerTower:guard.shape?.levels,potsPerLevel:guard.shape?.pots})));field.append(label);
      }
      form.append(field);
    }
    const label=el('label','What did you do?'),action=el('select');action.name='careAction';action.add(new Option('Choose a change',''));
    for(const [v,t] of [['stage','Update growth stage'],...(item.plantingLocation==='raised_bed'?[]:[['check','Set a date to check for a bed move'],['bed','Move to a bed']]),['harvest','Finish harvest and clear these plants'],['remove','Remove plants']])action.add(new Option(t,v));
    label.append(action);form.append(label);
    const stageLabelEl=el('label','Growth stage'),stage=el('select');stage.name='stage';
    for(const [v,t] of Object.entries(stageLabel).filter(([v])=>['sown','germinating','sprouted','growing','harvest_ready','harvesting'].includes(v)))stage.add(new Option(t,v));
    stage.value=item.status;stageLabelEl.append(stage);
    const bedLabel=el('label','Which bed?'),bed=el('input');bed.name='bedName';bed.maxLength=80;bed.placeholder='e.g. Back bed';bedLabel.append(bed);
    const checkLabelEl=el('label','When will you check these plants?'),checkDate=el('input');checkDate.type='date';checkDate.name='checkDate';checkDate.value=item.nextBedCheck||localDay();checkLabelEl.append(checkDate);
    const decision=el('button','Save change','btn primary');decision.type='submit';
    form.append(stageLabelEl,bedLabel,checkLabelEl,decision);
    function describe(){
      const count=checks.filter(c=>c.checked).length,which=pots.length?count+' of '+pots.length+' pots':cropName(item)+' in '+place(item);
      stageLabelEl.hidden=action.value!=='stage';bedLabel.hidden=action.value!=='bed';bed.required=!bedLabel.hidden;checkLabelEl.hidden=action.value!=='check';checkDate.required=!checkLabelEl.hidden;
      decision.disabled=!action.value||Boolean(pots.length&&!count)||(action.value==='stage'&&!stage.value)||(action.value==='bed'&&!bed.value.trim());
      status.textContent=!action.value?'Choose a change to review.':which+' · '+(action.value==='check'?'Check for a bed move on '+checkDate.value:action.value==='stage'?(stageLabel[stage.value]||'Choose a stage'):action.value==='bed'?'Move to '+(bed.value.trim()||'a named bed'):action.value==='harvest'?'Record the final harvest and release the space':'Mark finished and release the space')+'.';
    }
    form.oninput=describe;form.onchange=describe;describe();
    form.onsubmit=async e=>{
      e.preventDefault();if(decision.disabled)return;
      const note=status.textContent;
      const payload={cropId:id,expectedUpdatedAt:item.updatedAt,positions:checks.filter(c=>c.checked).map(c=>Number(c.value)),action:action.value,stage:stage.value,bedName:bed.value,checkDate:checkDate.value,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone};
      form.inert=true;close.disabled=true;dialog.oncancel=e=>e.preventDefault();status.textContent='Saving…';
      try{const saved=await planner.care(guard,payload);if(current()&&saved){dialog.close();success('Saved '+cropName(item)+'. '+note,saved);}}
      catch(error){if(current())status.textContent=error.message;}
      finally{if(form.isConnected){form.inert=false;close.disabled=false;dialog.oncancel=null;}}
    };
  }
  function draw(){
    if(!initialized)return;
    const list=document.querySelector('#proCropList'),query=document.querySelector('#proCropSearch').value.trim().toLowerCase(),filter=document.querySelector('#proCropFilter').value;
    const visible=records.filter(s=>(filter==='all'||(filter==='past'?isPast(s):!isPast(s)))&&(!document.querySelector('#proCropLocation').value||s.plantingLocation===document.querySelector('#proCropLocation').value)&&(!query||[s.crop,s.variety,s.notes,place(s)].join(' ').toLowerCase().includes(query)));
    document.querySelector('#proCropSummary').textContent=records.filter(s=>!isPast(s)).length+' current · '+records.filter(isPast).length+' past · '+visible.length+' shown';
    list.replaceChildren();
    if(!visible.length){list.append(el('p',records.length?'No crops match this view. Try All planted crops or clear the search.':'No planted crops recorded yet. Plant from Seed Vault or record a planting you already started.','crop-empty'));return}
    visible.sort((a,b)=>Number(Boolean(checkLabel(b)&&b.nextBedCheck<=localDay()))-Number(Boolean(checkLabel(a)&&a.nextBedCheck<=localDay()))||String(a.crop).localeCompare(String(b.crop))||String(b.sowDate||'').localeCompare(String(a.sowDate||'')));
    for(const item of visible){
      const box=el('details',null,'notebook-unit crop-card');box.dataset.cropId=item.id;
      const summary=el('summary');summary.append(el('strong',item.crop+(item.variety?' · '+item.variety:'')),el('span',[stageLabel[item.status]||item.status||'Stage not recorded',place(item),item.seedsSown!=null?item.seedsSown+' seeds sown':'',item.plantsPlanted!=null?item.plantsPlanted+' plants':'',checkLabel(item)].filter(Boolean).join(' · '),'unit-preview'));box.append(summary);
      const body=el('div',null,'unit-body'),facts=el('dl',null,'crop-facts');
      for(const [label,value] of [['Planted',item.plantedAt||item.sowDate||'Date not recorded'],['Location',place(item)],...(item.lastMove?[['Last move',item.lastMove]]:[]),...(item.seedsSown!=null?[['Seeds sown',item.seedsSown]]:[]),...(item.plantsPlanted!=null?[['Plants',item.plantsPlanted]]:[]),['Harvest window',item.expectedHarvestDate?item.expectedHarvestDate+(item.expectedHarvestEnd?' to '+item.expectedHarvestEnd:'')+' (estimate)':'Not estimated'],['Next succession',item.nextSuccessionDate||'Not scheduled']]){facts.append(el('dt',label),el('dd',String(value)))}
      body.append(facts);if(!isPast(item)&&['sprouted','growing'].includes(item.status)&&['nursery_for_hydropip','hydropip_tower'].includes(item.plantingLocation))body.append(el('p','Moving this crop outdoors? Check the packet, local weather and whether the starts have hardened off. Record the move once they are in the bed.'));if(item.notes)body.append(el('p',item.notes));
      const actions=el('div',null,'crop-actions');
      if(!isPast(item)&&!item.towerPositions?.length&&item.seedsSown>0){const edit=el('button','Update crop','btn');edit.type='button';edit.addEventListener('click',()=>callbacks.onEdit(item));actions.append(edit)}
      if(!isPast(item))actions.append(act('Manage planting',()=>managePlanting(item.id)));
      if(['hydropip_tower','nursery_for_hydropip'].includes(item.plantingLocation)&&!isPast(item)){const locate=el('button',item.plantingLocation==='nursery_for_hydropip'?'Move to tower':item.towerPositions?.length?'Edit tower location':'Choose tower & level','btn');locate.type='button';locate.onclick=()=>window.HydroPipTowerPlanner.locate(item.id);actions.append(locate);}
      const inventory=el('button','Find seed packets','btn');inventory.type='button';inventory.addEventListener('click',()=>callbacks.onVault(item.crop));actions.append(inventory);body.append(actions);box.append(body);list.append(box);
    }
  }
  window.HydroPipNotebookOrganization={
    init(options){
      callbacks=options;initialized=true;
      const controls=document.querySelector('.crop-controls'),label=el('label','Location'),byPlace=el('select');byPlace.id='proCropLocation';
      for(const [id,name] of [['','All locations'],['hydropip_tower','Towers'],['raised_bed','Beds'],['nursery_for_hydropip','Nursery']])byPlace.add(new Option(name,id));
      label.append(byPlace);controls.append(label);byPlace.onchange=draw;
      dialog=el('dialog',null,'crop-care-dialog');dialog.setAttribute('aria-label','Manage planting');document.body.append(dialog);
      receipt=el('div',null,'crop-care-receipt');receipt.setAttribute('role','status');receipt.tabIndex=-1;controls.before(receipt);
      const map=document.querySelector('#towerPlanner');
      if(map){const views=el('div',null,'crop-views');
        const list=act('Crop list',()=>{map.open=false;});
        map.before(views);views.append(list,map);map.querySelector('summary').textContent='Tower map';
        const sync=()=>{list.setAttribute('aria-pressed',String(!map.open));};
        map.addEventListener('toggle',sync);sync();
      }
      document.querySelector('#proCropAdd').addEventListener('click',()=>callbacks.onAdd());
      document.querySelector('#proCropSearch').addEventListener('input',draw);document.querySelector('#proCropFilter').addEventListener('change',draw);
      const planner=document.querySelector('[data-pro-panel="planner"]'),intro=planner.querySelector('.page-intro'),form=planner.querySelector('[data-rack-key="proReminderForm"]');
      form.classList.add('planner-add-task');form.querySelector('summary strong').textContent='+ Add a task';form.querySelector('.unit-preview').textContent='Title, date, and repeat';intro.after(form);
      const taskForm=form.querySelector('form');
      new MutationObserver(()=>{
        form.querySelector('summary strong').textContent=taskForm.elements.id.value?'Edit task':'+ Add a task';
        if(!taskForm.classList.contains('open'))form.open=false;
      }).observe(taskForm,{attributes:true,attributeFilter:['class']});
      const tasks=el('details',null,'notebook-unit planner-task-list');tasks.id='proPlannerTasks';const summary=el('summary');summary.append(el('strong','Tasks'),el('span','Your saved tasks','unit-preview'));tasks.append(summary);
      const body=el('div',null,'unit-body');body.append(planner.querySelector('.planner-filters'),planner.querySelector('.planner-grid .important-pane'));tasks.append(body);form.after(tasks);
      const tools=planner.querySelector('[data-rack-key="planner-tools"]');planner.append(tools);
      const oldGrid=planner.querySelector('.planner-grid');if(!oldGrid.textContent.trim())oldGrid.remove();
      // The page already has a single add-task row. Keep this older list shortcut
      // available to integrations but remove it from the visual/keyboard flow.
      const add=tasks.querySelector('[data-open-form="proReminderForm"]');if(add)add.hidden=true;
      const otherButton=tools.querySelector('[data-open-pro-page="calendar"]');if(otherButton)otherButton.closest('.notice-box').hidden=true;
      draw();
    },
    managePlanting,showList,
    renderCrops(items,projectId,growProfile={}){
      profile=growProfile||{};
      if(scope!==projectId){scope=projectId;if(initialized){dialog.close();receipt.replaceChildren();document.querySelector('#proCropLocation').value='';document.querySelector('#proCropSearch').value='';document.querySelector('#proCropFilter').value='current'}}
      records=items.filter(s=>(s.plantingLocation||'seed_vault')!=='seed_vault');draw();
    },
    revealCrop(id){showList();document.querySelector('#proCropLocation').value='';const item=records.find(s=>s.id===id);if(!item)return;document.querySelector('#proCropFilter').value=isPast(item)?'past':'all';document.querySelector('#proCropSearch').value='';draw();const box=[...document.querySelectorAll('[data-crop-id]')].find(n=>n.dataset.cropId===id);if(box){box.open=true;box.scrollIntoView({block:'center'});box.querySelector('summary').focus()}},
    updateTasks(items,key,today){const active=items.filter(i=>i.status==='active');const overdue=active.filter(i=>key(i)&&key(i)<today).length,due=active.filter(i=>key(i)===today).length;const summary=document.querySelector('#proPlannerTasks .unit-preview');if(summary)summary.textContent=active.length+' active · '+overdue+' overdue · '+due+' today'}
  };
})();
