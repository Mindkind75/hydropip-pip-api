import {createHash,randomUUID} from 'node:crypto';
import {conversationStorage,normalizeSeed} from './pipMemory.js';
import {getSeedSowRecommendation} from './plantingCalendar.js';

const fail=(message,statusCode=400)=>{throw Object.assign(Error(message),{statusCode})};
const past=s=>s.plantingLocation==='finished'||['harvested','finished','failed'].includes(s.status);
const active=s=>s.plantingLocation==='hydropip_tower'&&!past(s);
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const hash=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const integer=(v,min,max)=>Number.isInteger(Number(v))&&Number(v)>=min&&Number(v)<=max;
const today=(timezone='UTC')=>{try{return new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}catch{fail('Choose a valid time zone.')}};
function validDay(v){return /^\d{4}-\d{2}-\d{2}$/.test(v||'')&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;}
export function towerShape(p){const towers=Number(p.towerCount),levels=Number(p.levelsPerTower),pots=Number(p.potsPerLevel)||4;return integer(towers,1,40)&&integer(levels,1,20)&&integer(pots,1,8)&&towers*levels*pots<=1600?{towers,levels,pots,capacity:towers*levels*pots}:null;}
function coords(index,shape){return{tower:Math.floor(index/(shape.levels*shape.pots))+1,level:Math.floor(index/shape.pots)%shape.levels+1,face:String.fromCharCode(65+index%shape.pots)};}
function missing(p){const fields={towerArrangement:'tower arrangement',towerSpacingInches:'space between towers',levelSpacingInches:'space between levels',potSpacingInches:'space between pots on a level',potVolumeLiters:'pot volume',lightDirection:'light direction',plantSupports:'plant supports',reservoirConnections:'reservoir connections',medium:'growing medium',pumpSchedule:'feeding schedule',areaType:'growing environment'};return Object.entries(fields).filter(([k])=>['towerSpacingInches','levelSpacingInches','potSpacingInches','potVolumeLiters'].includes(k)?!(Number(p[k])>0&&Number(p[k])<=500):!p[k]).map(([,label])=>label);}
function fingerprint(state){return hash([state.project.systemProfile,[...state.seeds].sort((a,b)=>a.id.localeCompare(b.id))]);}
function recommendation(seed,p,date){
  if(seed.packetWindowStart&&seed.packetWindowEnd&&validDay(seed.packetWindowStart)&&validDay(seed.packetWindowEnd))return {decision:date>=seed.packetWindowStart&&date<=seed.packetWindowEnd?'plant_now':'wait',bestSowDate:date<seed.packetWindowStart?seed.packetWindowStart:null,reason:'Your reviewed packet/local planting window: '+seed.packetWindowStart+' to '+seed.packetWindowEnd,source:'Saved packet/local window'};
  if(/indoor|greenhouse/i.test(p.areaType||''))return {decision:'check',reason:'Outdoor zone dates do not establish indoor readiness. Save a reviewed planting window in Seed Vault.',source:'Indoor conditions need review'};
  const r=getSeedSowRecommendation({crop:seed.crop,growZone:p.growZone,location:p.location,areaType:p.areaType,date});
  return r?.status==='recommended'?{decision:r.decision,bestSowDate:r.bestSowDate,reason:r.reason,source:'Seasonal zone estimate; confirm local conditions',method:r.method}:{decision:'check',reason:'No supported timing window. Add a reviewed planting window in Seed Vault.',source:'Timing not established'};
}
function eligibility(s,p,date){const timing=recommendation(s,p,date),issues=[];if(!(s.plantSpacingInches>0))issues.push('Add mature spacing from the packet or a crop reference in Seed Vault.');if(!s.towerFitReviewed)issues.push('Review this variety’s pot size, light, support and feeding fit in Seed Vault.');if(timing.decision==='check')issues.push(timing.reason);if(/tomato|pepper|cucumber|squash|melon|eggplant/i.test(s.crop)&&(!p.plantSupports||p.plantSupports==='none'))issues.push('This larger crop needs a support plan in Profile.');return {record:s,seedId:s.id,crop:s.crop,variety:s.variety,packsOnHand:s.packsOnHand,spacing:s.plantSpacingInches,timing,issues,eligible:!issues.length};}
function makeView(state){const p=state.project.systemProfile,shape=towerShape(p),date=today(),unmapped=state.seeds.filter(active).filter(s=>!s.towerPositions?.length);return {profile:p,shape,missing:missing(p),fingerprint:fingerprint(state),plan:state.plan?Object.fromEntries(Object.entries(state.plan).filter(([k])=>k!=="undo")):null,undoId:state.plan?.undo?.id||null,nursery:state.seeds.filter(s=>s.plantingLocation==='nursery_for_hydropip'&&!past(s)).map(s=>({id:s.id,crop:s.crop,variety:s.variety,positions:[],nursery:true,plantsPlanted:s.plantsPlanted,seedsSprouted:s.seedsSprouted,sourceSeedId:s.sourceSeedId,status:s.status,spacing:s.plantSpacingInches})),existing:state.seeds.filter(active).map(s=>({id:s.id,crop:s.crop,variety:s.variety,positions:s.towerPositions||[],spacing:s.plantSpacingInches,status:s.status,sourceSeedId:s.sourceSeedId})),inventory:state.seeds.filter(s=>(s.plantingLocation||'seed_vault')==='seed_vault').map(s=>eligibility(s,p,date)),unmapped:unmapped.map(s=>({id:s.id,crop:s.crop,variety:s.variety,quantity:s.plantsPlanted||s.seedsSown||null})),stale:!!state.plan&&(state.plan.profileHash!==hash(p)||state.plan.sourceHash!==fingerprint(state)),today:date};}

// Serialize plan mutations with the same grow lock used by reviewed actions.
async function transaction(args,run){
  if(!args.subscription?.active)fail('Tower planning requires Pip Pro.',402);
  const storage=await conversationStorage();
  if(storage.pool){const client=await storage.pool.connect();try{await client.query('begin');const row=(await client.query('select id,user_id,title,system_profile from pip_projects where id=$1 and user_id=$2 for update',[args.projectId,args.userId])).rows[0];if(!row)fail('Grow not found.',404);const seeds=(await client.query('select * from pip_seeds where project_id=$1 and user_id=$2 order by id for update',[args.projectId,args.userId])).rows.map(r=>({...r.seed,id:r.id,createdAt:r.created_at.toISOString(),updatedAt:r.updated_at.toISOString()}));const state={project:{id:row.id,title:row.title,systemProfile:row.system_profile},seeds,plan:(await client.query('select plan from pip_tower_plans where project_id=$1 and user_id=$2',[args.projectId,args.userId])).rows[0]?.plan};const before=structuredClone(state),result=run(state);if(result.write){attachUndo(state,before,result);result.value=makeView(state);await client.query('insert into pip_tower_plans(project_id,user_id,plan) values($1,$2,$3::jsonb) on conflict(project_id) do update set plan=excluded.plan',[args.projectId,args.userId,JSON.stringify(state.plan)]);for(const id of result.deletedSeedIds||[])await client.query('delete from pip_seeds where id=$1 and project_id=$2 and user_id=$3',[id,args.projectId,args.userId]);for(const s of result.seeds||[])await client.query('insert into pip_seeds(id,project_id,user_id,seed,created_at,updated_at) values($1,$2,$3,$4::jsonb,$5,$6) on conflict(id) do update set seed=excluded.seed,updated_at=excluded.updated_at',[s.id,args.projectId,args.userId,JSON.stringify(s),s.createdAt,s.updatedAt]);}await client.query('commit');return result.value;}catch(e){await client.query('rollback');throw e}finally{client.release()}}
  const db=structuredClone(storage.read()),project=db.projects[args.projectId];if(!project||project.userId!==args.userId)fail('Grow not found.',404);const state={project,seeds:[...(db.seeds?.[args.projectId]||[])].sort((a,b)=>a.id.localeCompare(b.id)),plan:db.towerPlans?.[args.projectId]};const before=structuredClone(state),result=run(state);if(result.write){attachUndo(state,before,result);result.value=makeView(state);db.towerPlans||={};db.towerPlans[args.projectId]=state.plan;db.seeds||={};const map=new Map(state.seeds.filter(s=>!(result.deletedSeedIds||[]).includes(s.id)).map(s=>[s.id,s]));for(const s of result.seeds||[])map.set(s.id,s);db.seeds[args.projectId]=[...map.values()];storage.write(db)}return result.value;
}
function attachUndo(state,before,result){
  if(result.undoing||result.draftOnly||!state.plan)return;
  const changed=new Set((result.seeds||[]).map(s=>s.id));
  const previous=before.plan?structuredClone(before.plan):null;if(previous)delete previous.undo;
  state.plan.undo={id:randomUUID(),fingerprint:fingerprint(state),plan:previous,seeds:before.seeds.filter(s=>changed.has(s.id)),inserted:[...changed].filter(id=>!before.seeds.some(s=>s.id===id))};
}
export const getTowerPlan=args=>transaction(args,state=>({value:makeView(state)}));
function checkVersion(state,args){if(args.baseRevision!==(state.plan?.revision||0))fail('The plan changed on another device. Reload before saving.',409);if(args.fingerprint!==fingerprint(state))fail('Your profile or crop records changed. Reload and review the plan.',409);}
function occupied(state,shape){const map=new Map();for(const seed of state.seeds.filter(active)){for(const index of seed.towerPositions||[]){if(!integer(index,0,shape.capacity-1)||map.has(index))fail('Existing crop positions conflict with this setup. Correct them before planning.',409);map.set(index,seed)}}return map;}
export function buildTowerDraft(state,selection,allowEmpty=false){
  const p=state.project.systemProfile,shape=towerShape(p);if(!shape)fail('Complete tower count, levels and pots per level in Profile.');if(missing(p).length)fail('Complete Profile: '+missing(p).join(', ')+'.');if(state.seeds.some(s=>active(s)&&!s.towerPositions?.length))fail('Assign your existing tower crops before adding new plants.');
  if(!Array.isArray(selection)||(!allowEmpty&&selection.length<1)||selection.length>30)fail('Choose between one and thirty owned varieties.');if(new Set(selection.map(s=>s.seedId)).size!==selection.length)fail('Choose each seed variety once.');
  const used=occupied(state,shape),slots=Array.from({length:shape.capacity},(_,index)=>({index,...coords(index,shape),status:used.has(index)?'growing':'available',cropId:used.get(index)?.id||null,crop:used.get(index)?.crop||null,variety:used.get(index)?.variety||null,spacing:used.get(index)?.plantSpacingInches||null,reason:used.has(index)?'Saved planted crop':'Available; no crop assigned.'}));
  const plants=[...used].map(([index,s])=>({index,spacing:s.plantSpacingInches||null}));if(plants.some(p=>!p.spacing))fail('Existing mapped crops need mature spacing before new positions can be proposed.');
  function conflict(a,b,spacing){const x=coords(a,shape),y=coords(b,shape),required=Math.max(spacing,y.spacing||0);if(x.tower!==y.tower)return Number(p.towerSpacingInches)<required;return (x.face===y.face||Number(p.potSpacingInches)<required)&&Math.abs(x.level-y.level)*Number(p.levelSpacingInches)<required;}
  const unplaced=[],items=[];for(const input of selection){const s=state.seeds.find(s=>s.id===input.seedId&&(s.plantingLocation||'seed_vault')==='seed_vault'&&s.packsOnHand>0);if(!s)fail('A selected packet is no longer in your Seed Vault.',409);if(!integer(input.quantity,1,shape.capacity))fail('Enter a whole-number plant quantity within your system capacity.');const info=eligibility(s,p,today());if(!info.eligible)fail(s.crop+': '+info.issues.join(' '));const status=['plant_now'].includes(info.timing.decision)?'plant_now':'plant_later';items.push({seedId:s.id,crop:s.crop,variety:s.variety,quantity:Number(input.quantity),timing:info.timing,spacing:s.plantSpacingInches});let placed=0;for(const slot of slots){if(placed>=Number(input.quantity))break;if(slot.status!=='available'||slots.some(other=>other.tower===slot.tower&&other.level===slot.level&&other.crop&&((other.seedId&&other.seedId!==s.id)||other.crop!==s.crop||(other.variety||'')!==(s.variety||'')))||plants.some(a=>conflict(a.index,slot.index,Math.max(a.spacing,s.plantSpacingInches))))continue;Object.assign(slot,{status,seedId:s.id,crop:s.crop,variety:s.variety,spacing:s.plantSpacingInches,reason:status==='plant_now'?'Seasonal candidate. Confirm conditions and readiness before planting.':info.timing.reason,plantAfter:info.timing.bestSowDate||null});plants.push({index:slot.index,spacing:s.plantSpacingInches});placed++}if(placed<Number(input.quantity))unplaced.push({crop:s.crop,quantity:Number(input.quantity)-placed,reason:'No remaining position has enough room for the spacing you saved.'});}
  for(const slot of slots)if(slot.status==='available'&&plants.some(a=>conflict(a.index,slot.index,a.spacing))){slot.status='keep_clear';slot.reason='Clearance for a nearby plant’s reviewed mature spacing.';}
  return {revision:(state.plan?.revision||0)+1,profileHash:hash(p),sourceHash:fingerprint(state),profile:p,shape,items,slots,unplaced,createdAt:new Date().toISOString(),receipts:state.plan?.receipts||{},basis:'Positions allow for the mature spacing you saved. Check light, pot/root space, supports and shared feeding before planting.'};
}
export const previewTowerPlan=args=>transaction(args,state=>{checkVersion(state,args);return {value:{draft:buildTowerDraft(state,args.selection),fingerprint:fingerprint(state)}}});
export const saveTowerPlan=args=>transaction(args,state=>{checkVersion(state,args);if(args.confirm!==true)fail('Review the planting plan before saving.');state.plan=buildTowerDraft(state,args.selection);return {write:true,value:makeView(state)}});
export const mapExistingCrop=args=>transaction(args,state=>{
 checkVersion(state,args);
 const shape=towerShape(state.project.systemProfile);
 if(!shape)fail('Complete tower dimensions first.');
 if(args.confirm!==true)fail('Confirm existing positions.');
 const crop=state.seeds.find(s=>s.id===args.cropId&&!past(s)&&['hydropip_tower','nursery_for_hydropip'].includes(s.plantingLocation));
 if(!crop)fail('Current planting not found.',404);
 const positions=args.positions;
 if(!Array.isArray(positions)||!positions.length||new Set(positions).size!==positions.length||
    positions.some(i=>!Number.isInteger(i)||i<0||i>=shape.capacity))fail('Select distinct positions for the existing plants.');
 const owners=occupied({...state,seeds:state.seeds.filter(s=>s.id!==crop.id)},shape);
 if(positions.some(i=>owners.has(i)))fail('A selected position is already growing another crop.',409);
 const now=new Date().toISOString();
 const transplant=crop.plantingLocation==='nursery_for_hydropip';
 const moved={...crop,towerPositions:positions,plantsPlanted:positions.length,plantSpacingInches:Number(args.spacing)||crop.plantSpacingInches,updatedAt:now};
 if(transplant){
  if(args.transplant!==true)fail('Confirm the seedlings moved from the nursery.');
  if(!Number.isInteger(args.remaining)||args.remaining<0||args.remaining>10000)fail('Enter the number still in the nursery.');
  const knownCount=crop.plantsPlanted??crop.seedsSprouted??crop.seedsSown;
  if(knownCount!=null&&positions.length+args.remaining>knownCount)fail('The number moved plus those left exceeds this nursery planting. Check the counts.');
  if(state.plan?.slots?.some(s=>positions.includes(s.index)&&['plant_now','plant_later'].includes(s.status)&&s.seedId!==crop.sourceSeedId))fail('A selected pot is planned for another crop. Choose an open pot or change its plan first.',409);
  const date=today(args.timezone||'UTC');
  Object.assign(moved,{plantingLocation:'hydropip_tower',method:'transplant',plantedAt:date,lastMove:'From nursery to tower · '+date});
 }
 const updates=[];
 if(transplant&&args.remaining>0){
  // The remaining tray keeps the original sowing count and source packet.
  Object.assign(moved,{id:'seed_'+randomUUID(),createdAt:now,seedsSown:null,seedsSprouted:null});
  const tray=normalizeSeed({...crop,plantsPlanted:args.remaining,updatedAt:now});
  state.seeds=state.seeds.map(s=>s.id===tray.id?tray:s);updates.push(tray);
 }
 const saved=normalizeSeed(moved);
 if(saved.id===crop.id)state.seeds=state.seeds.map(s=>s.id===crop.id?saved:s);
 else state.seeds.push(saved);
 updates.push(saved);manualPlan(state);refreshClearance(state);state.plan.revision++;
 return {write:true,seeds:updates};
});
function plantTowerState(args,state){
  if(!args.operationId||!/^[-\w]{8,100}$/.test(args.operationId))fail('A planting operation identifier is required.');if(state.plan?.receipts?.[args.operationId])return {value:makeView(state)};checkVersion(state,args);if(!state.plan)fail('Choose a seed for the level first.');const manualSelection=Array.isArray(args.positions)&&args.positions.length&&args.positions.every(i=>state.plan.slots.find(s=>s.index===i)?.manual);if(!manualSelection&&(state.plan.profileHash!==hash(state.project.systemProfile)||state.plan.sourceHash!==fingerprint(state)))fail('Profile, packets or planted crops changed. Rebuild and review the plan.',409);if(manualSelection)manualPlan(state);if(args.confirm!==true||args.conditionsConfirmed!==true)fail('Confirm that the plants or seeds are in these positions and conditions are suitable.');if(!validDay(args.date)||args.date>today(args.timezone||'UTC'))fail('Enter the actual planting date, not a future date.');if(!['direct_sow','transplant'].includes(args.method))fail('Choose seeds sown or seedlings transplanted.');const indices=args.positions;if(!Array.isArray(indices)||!indices.length||new Set(indices).size!==indices.length)fail('Choose positions planted today.');const occupiedNow=occupied(state,state.plan.shape);const selected=indices.map(i=>state.plan.slots.find(s=>s.index===i));if(selected.some(s=>!s||!['plant_now','plant_later'].includes(s.status)||occupiedNow.has(s.index)))fail('A selected position is no longer available for planting.',409);
  const groups=new Map();for(const slot of selected){const packet=state.seeds.find(s=>s.id===slot.seedId&&(s.plantingLocation||'seed_vault')==='seed_vault');if(!packet)fail('A planned seed packet changed. Review the plan.',409);const info=eligibility(packet,state.project.systemProfile,args.date);if(!slot.manual&&(slot.needsReview||!info.eligible||info.timing.decision!=='plant_now'))fail(packet.crop+': timing or fit still needs review in Seed Vault.');if(!groups.has(packet.id))groups.set(packet.id,{packet,slots:[]});groups.get(packet.id).slots.push(slot)}
  const seeds=[],now=new Date().toISOString();for(const {packet,slots}of groups.values()){const id='seed_'+randomUUID();const saved=normalizeSeed({crop:packet.crop,variety:packet.variety,source:packet.source,packsOnHand:0,id,status:args.method==='transplant'?'growing':'sown',plantingLocation:'hydropip_tower',method:args.method,sowDate:args.method==='direct_sow'?args.date:null,plantedAt:args.date,plantsPlanted:slots.length,seedsSown:args.method==='direct_sow'?slots.length:null,sourceSeedId:packet.id,towerPositions:slots.map(s=>s.index),plantSpacingInches:packet.plantSpacingInches,notes:'Recorded from tower plan. '+(args.method==='direct_sow'?'One seed per selected position; record extra sowing separately.':'Seedling planting date; original sowing date not assumed.'),createdAt:now,updatedAt:now});seeds.push(saved);for(const slot of slots)Object.assign(slot,{status:'growing',cropId:id,reason:'Confirmed planted on '+args.date});}
  state.seeds.push(...seeds);state.plan.sourceHash=fingerprint(state);state.plan.revision++;state.plan.receipts[args.operationId]={at:now,recordIds:seeds.map(s=>s.id)};return {write:true,seeds,value:makeView(state)};
}
export const confirmTowerPlanting=args=>transaction(args,state=>plantTowerState(args,state));

function fieldProposal(state,args){
 const shape=towerShape(state.project.systemProfile);if(!shape)fail('Set up your tower count and levels first.');
 if(!integer(args.tower,1,shape.towers)||!integer(args.level,1,shape.levels))fail('Choose a tower and level in this garden.');
 const packets=state.seeds.filter(s=>(s.plantingLocation||'seed_vault')==='seed_vault');
 const query=String(args.crop||'').trim().toLowerCase();
 const matches=args.seedId?packets.filter(s=>s.id===args.seedId):packets.filter(s=>[s.crop,[s.crop,s.variety].filter(Boolean).join(' ')].some(v=>String(v).toLowerCase()===query));
 if(matches.length!==1)fail(matches.length?'There is more than one matching variety. Choose the variety in your Seed Vault.':'Choose a crop already in your Seed Vault.');
 const seed=matches[0],occupiedNow=occupied(state,shape);
 const indices=Array.from({length:shape.pots},(_,face)=>(Number(args.tower)-1)*shape.levels*shape.pots+(Number(args.level)-1)*shape.pots+face);
 if(indices.some(i=>occupiedNow.has(i)))fail('This level already has plants. Use the tower map to check or change individual pots.',409);
 if(!['direct_sow','transplant'].includes(args.method))fail('Are you sowing seeds or moving seedlings?');
 const date=args.date||today(args.timezone||'UTC');if(!validDay(date)||date>today(args.timezone||'UTC'))fail('Choose the actual planting date, today or earlier.');
 const input={tower:Number(args.tower),level:Number(args.level),seedId:seed.id,method:args.method,date,timezone:args.timezone||'UTC',baseRevision:state.plan?.revision||0,fingerprint:fingerprint(state)};
 const crop=seed.crop+(seed.variety?' '+seed.variety:'');
 const spokenDate=date===today(input.timezone)?'today':new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
 const readback=`${state.project.title}. Tower ${input.tower}, level ${input.level}. ${shape.pots} pots of ${crop}. ${args.method==='transplant'?'Seedlings transplanted':'One seed sown in each pot'}. Planting date ${spokenDate}.`;
 return {kind:'tower',grow:state.project.title,projectId:state.project.id,crop,cropName:seed.crop,variety:seed.variety,quantity:shape.pots,input,rows:[{label:'Plant this level',before:'No plants recorded',after:readback}],readback,shape};
}
export const previewFieldPlanting=args=>transaction(args,state=>({value:{review:fieldProposal(state,args)}}));
export const confirmFieldPlanting=args=>transaction(args,state=>{
 if(!args.operationId||!/^[-\w]{8,100}$/.test(args.operationId))fail('A planting operation identifier is required.');
 if(state.plan?.receipts?.[args.operationId])return {value:makeView(state)};
 checkVersion(state,args);const review=fieldProposal(state,args);manualPlan(state);
 for(const i of Array.from({length:review.shape.pots},(_,face)=>(review.input.tower-1)*review.shape.levels*review.shape.pots+(review.input.level-1)*review.shape.pots+face)){
  Object.assign(state.plan.slots[i],{status:'plant_now',seedId:review.input.seedId,crop:review.cropName,variety:review.variety,manual:true,needsReview:false});
 }
 const positions=state.plan.slots.filter(s=>s.tower===review.input.tower&&s.level===review.input.level).map(s=>s.index);
 return plantTowerState({...args,positions,date:review.input.date},state);
});

function towerResetProposal(state,args){
 const shape=towerShape(state.project.systemProfile),keep=args.keep;
 if(!shape||!keep||!integer(keep.tower,1,shape.towers)||!integer(keep.level,1,shape.levels)||!integer(keep.count,1,shape.pots)||!String(keep.crop||'').trim())fail('Specify which tower, level, crop and how many plants to keep.');
 if(state.seeds.some(s=>active(s)&&!s.towerPositions?.length))fail('Some planted crops have no tower location saved. Locate those plants before clearing the towers.');
 const owners=occupied(state,shape),stem=s=>String(s).trim().toLowerCase().replace(/s$/,'');
 let retained=[...owners].filter(([i,c])=>{const p=coords(i,shape);return p.tower===Number(keep.tower)&&p.level===Number(keep.level)&&stem(c.crop).includes(stem(keep.crop));}).map(([i])=>i);
 if(keep.pots!==undefined){if(!Array.isArray(keep.pots)||keep.pots.length!==Number(keep.count)||new Set(keep.pots.map(s=>String(s).toUpperCase())).size!==keep.pots.length)fail('Choose distinct pot letters to keep.');const wanted=keep.pots.map(s=>String(s).toUpperCase());if(wanted.some(s=>!/^[A-H]$/.test(s)||s.charCodeAt(0)-65>=shape.pots))fail('Choose existing pot letters on this level.');retained=retained.filter(i=>wanted.includes(coords(i,shape).face));}
 if(retained.length!==Number(keep.count))fail(`I need the exact ${keep.count} ${keep.crop} pots on tower ${keep.tower}, level ${keep.level}. Which pot letters contain those plants?`);
 const query=stem(args.crop),packets=state.seeds.filter(s=>(s.plantingLocation||'seed_vault')==='seed_vault'&&(args.seedId?s.id===args.seedId:[s.crop,[s.crop,s.variety].filter(Boolean).join(' ')].some(v=>stem(v)===query)));
 if(packets.length!==1)fail(packets.length?'Which variety should replace the cleared plants? There is more than one matching seed in your notebook.':'Which saved seed variety should replace the cleared plants?');
 if(!['direct_sow','transplant'].includes(args.method))fail('Are you planting seeds or transplanting seedlings?');
 const date=args.date||today(args.timezone||'UTC');if(!validDay(date)||date>today(args.timezone||'UTC'))fail('Use the actual planting date, today or earlier.');
 const seed=packets[0],crop=[seed.crop,seed.variety].filter(Boolean).join(' '),removed=[...owners.keys()].filter(i=>!retained.includes(i)).length;
 const input={crop:seed.crop,seedId:seed.id,method:args.method,date,timezone:args.timezone||'UTC',keep:{tower:Number(keep.tower),level:Number(keep.level),crop:keep.crop,count:Number(keep.count),pots:retained.map(i=>coords(i,shape).face)},baseRevision:state.plan?.revision||0,fingerprint:fingerprint(state)};
 const quantity=shape.capacity-retained.length;
 const readback=`${state.project.title}. Clear all ${shape.towers} towers except the ${retained.length} ${keep.crop} plants in tower ${keep.tower}, level ${keep.level}, pots ${input.keep.pots.join(' and ')}. Keep those plants unchanged. Mark ${removed} other planted pots as removed. Record ${quantity} ${crop} ${args.method==='direct_sow'?'seeds, one per remaining pot':'seedlings in the remaining pots'}. Planting date ${date===today(input.timezone)?'today':date}.`;
 return {kind:'tower_reset',grow:state.project.title,projectId:state.project.id,shape,input,quantity,crop,keptPositions:retained,removedCount:removed,readback,rows:[{label:'Clear and replant towers',before:removed+' other planted pots',after:readback}]};
}
export const previewTowerReset=args=>transaction(args,state=>({value:{review:towerResetProposal(state,args)}}));
export const confirmTowerReset=args=>transaction(args,state=>{
 if(!args.operationId||!/^[-\w]{8,100}$/.test(args.operationId))fail('A planting operation identifier is required.');
 if(state.plan?.receipts?.[args.operationId])return {value:makeView(state)};
 checkVersion(state,args);if(args.confirm!==true||args.resetConfirmed!==true||args.conditionsConfirmed!==true)fail('Confirm clearing the other plants, preserving the listed pots and completing this planting.');
 const review=towerResetProposal(state,args),keep=new Set(review.keptPositions),updates=[],now=new Date().toISOString();
 for(const crop of [...state.seeds].filter(active)){
  const retained=crop.towerPositions.filter(i=>keep.has(i)),removed=crop.towerPositions.filter(i=>!keep.has(i));if(!removed.length)continue;
  const changed=normalizeSeed({...crop,id:retained.length?'seed_'+randomUUID():crop.id,towerPositions:removed,plantsPlanted:removed.length,seedsSown:crop.seedsSown===crop.towerPositions.length?removed.length:crop.seedsSown,status:'finished',updatedAt:now});
  if(retained.length){const saved=normalizeSeed({...crop,towerPositions:retained,plantsPlanted:retained.length,seedsSown:crop.seedsSown===crop.towerPositions.length?retained.length:crop.seedsSown,updatedAt:now});state.seeds=state.seeds.map(s=>s.id===crop.id?saved:s);updates.push(saved);state.seeds.push(changed);}else state.seeds=state.seeds.map(s=>s.id===crop.id?changed:s);updates.push(changed);
 }
 manualPlan(state);const packet=state.seeds.find(s=>s.id===review.input.seedId);const positions=[];
 for(const slot of state.plan.slots){if(keep.has(slot.index))continue;clearSlot(slot);Object.assign(slot,{status:'plant_now',seedId:packet.id,crop:packet.crop,variety:packet.variety,manual:true,needsReview:false});positions.push(slot.index);}
 // The external fingerprint was checked before this transaction's removals.
 const result=plantTowerState({...args,positions,date:review.input.date,fingerprint:fingerprint(state)},state);result.seeds=[...updates,...result.seeds];return result;
});

export const finishTowerCrop=args=>transaction(args,state=>{checkVersion(state,args);if(args.confirm!==true)fail('Confirm the crop has been removed before releasing its positions.');const crop=state.seeds.find(s=>s.id===args.cropId&&active(s));if(!crop)fail('Current mapped crop not found.',404);const saved=normalizeSeed({...crop,status:'finished',updatedAt:new Date().toISOString()});state.seeds=state.seeds.map(s=>s.id===crop.id?saved:s);if(state.plan){for(const slot of state.plan.slots)if(slot.cropId===crop.id)Object.assign(slot,{status:'available',cropId:null,crop:null,seedId:null,reason:'Crop removed. Rebuild the plan to reuse this space.'});state.plan.revision++;state.plan.sourceHash=fingerprint(state);}return {write:true,seeds:[saved],value:makeView(state)}});
function freshPlan(state){if(state.plan&&(state.plan.profileHash!==hash(state.project.systemProfile)||state.plan.sourceHash!==fingerprint(state)))fail('Saved information changed. Review new suggestions before editing this plan.',409);}
function clearSlot(slot){Object.assign(slot,{status:'available',crop:null,variety:null,cropId:null,seedId:null,spacing:null,reason:'Available; no crop assigned.'});}
function refreshClearance(state){
 const plan=state.plan,p=state.project.systemProfile,shape=plan.shape;
 const crops=new Map(state.seeds.filter(active).map(s=>[s.id,s]));
 for(const s of plan.slots){if(s.status==='keep_clear')clearSlot(s);if(s.status==='growing'){const c=crops.get(s.cropId);if(c)s.spacing=c.plantSpacingInches;}}
 const plants=plan.slots.filter(s=>['growing','plant_now','plant_later'].includes(s.status));
 for(const s of plan.slots.filter(s=>s.status==='available'))if(plants.some(a=>{const d=Number(a.spacing)||0;if(a.tower!==s.tower)return Number(p.towerSpacingInches)<d;return(a.face===s.face||Number(p.potSpacingInches)<d)&&Math.abs(a.level-s.level)*Number(p.levelSpacingInches)<d;})){s.status='keep_clear';s.reason='Leave empty for a nearby plant’s mature spacing.';}
 plan.items=[...new Set(plan.slots.filter(s=>['plant_now','plant_later'].includes(s.status)).map(s=>s.seedId))].map(id=>{const s=state.seeds.find(s=>s.id===id);return{seedId:id,crop:s?.crop,variety:s?.variety,quantity:plan.slots.filter(s=>s.seedId===id&&['plant_now','plant_later'].includes(s.status)).length};});
}
function manualPlan(state){
 const shape=towerShape(state.project.systemProfile);if(!shape)fail('Enter how many towers and how many levels per tower.');
 const owners=occupied(state,shape),stale=!!state.plan&&state.plan.sourceHash!==fingerprint(state),previous=state.plan;
 state.plan={...previous,revision:previous?.revision||0,shape,profile:state.project.systemProfile,profileHash:hash(state.project.systemProfile),sourceHash:fingerprint(state),receipts:previous?.receipts||{},items:previous?.items||[],slots:Array.from({length:shape.capacity},(_,index)=>{const prior=previous?.slots.find(s=>s.index===index),owner=owners.get(index);const slot={index,...coords(index,shape),status:'available',...prior};if(stale&&['plant_now','plant_later'].includes(slot.status)&&!slot.manual)slot.needsReview=true;if(owner)Object.assign(slot,{status:'growing',cropId:owner.id,crop:owner.crop,variety:owner.variety,spacing:owner.plantSpacingInches});else if(slot.status==='growing')clearSlot(slot);return slot;})};return state.plan;
}
export const saveTowerLevel=args=>transaction(args,state=>{
 checkVersion(state,args);if(args.confirm!==true)fail('Confirm your level choice.');const shape=towerShape(state.project.systemProfile);
 if(!shape||!integer(args.tower,1,shape.towers)||!integer(args.level,1,shape.levels)||!integer(args.quantity,0,shape.pots))fail('Choose a valid tower, level and number of pots.');
 const packet=state.seeds.find(s=>s.id===args.seedId&&(s.plantingLocation||'seed_vault')==='seed_vault');if(Number(args.quantity)&&!packet)fail('Choose a seed from your Seed Vault.');
 manualPlan(state);let targets=state.plan.slots.filter(s=>s.tower===Number(args.tower)&&s.level===Number(args.level));
 if(args.positions!==undefined){
  if(!Array.isArray(args.positions)||!args.positions.length||new Set(args.positions).size!==args.positions.length||args.positions.some(i=>!Number.isInteger(i)||!targets.some(s=>s.index===i))||Number(args.quantity)!==args.positions.length)fail('Choose the exact pots on this level.');
  targets=targets.filter(s=>args.positions.includes(s.index));
  if(targets.some(s=>s.status==='growing'))fail('A selected pot is already planted. Choose an empty pot.',409);
 }
 if(Number(args.quantity)&&targets.some(s=>s.status==='growing'&&(s.crop!==packet.crop||(s.variety||'')!==(packet.variety||''))))fail('Another crop is planted on this level. Move or remove it before choosing a different crop.');
 const free=targets.filter(s=>s.status!=='growing');if(Number(args.quantity)>free.length)fail('This level has '+free.length+' unplanted pots.');
 for(const slot of free)clearSlot(slot);
 for(const slot of free.slice(0,Number(args.quantity)))Object.assign(slot,{status:'plant_now',seedId:packet.id,crop:packet.crop,variety:packet.variety,spacing:packet.plantSpacingInches,manual:true,needsReview:false,reason:'Chosen by you. Saved placement, not a planting-time or spacing recommendation.'});
 refreshClearance(state);state.plan.revision++;return{write:true,value:makeView(state)};
});
export const updateTowerPositions=args=>transaction(args,state=>{
 checkVersion(state,args);manualPlan(state);
 if(args.confirm!==true||!['stage','remove'].includes(args.action))fail('Confirm the crop update.');
 if(args.action==='stage'&&!['sown','germinating','sprouted','growing','harvest_ready','harvesting'].includes(args.stage))fail('Choose a valid growth stage.');
 const indices=args.positions;if(!Array.isArray(indices)||!indices.length||new Set(indices).size!==indices.length||indices.some(i=>!Number.isInteger(i)))fail('Choose the planted pots to update.');
 const owners=occupied(state,state.plan.shape);if(indices.some(i=>!owners.has(i)))fail('A selected pot no longer contains a current plant.',409);
 const updates=changeMappedPlants(state,owners,indices,args);
 refreshClearance(state);state.plan.revision++;state.plan.sourceHash=fingerprint(state);return{write:true,seeds:updates,value:makeView(state)};
});
const cropStages=new Set(['sown','germinating','sprouted','growing','harvest_ready','harvesting']);
function changedCrop(crop,args){
 if(args.action==='check')return {nextBedCheck:args.checkDate};
 if(args.action==='bed')return {nextBedCheck:null,plantingLocation:'raised_bed',bedName:args.bedName.trim(),towerPositions:[],lastMove:'From '+(crop.plantingLocation==='nursery_for_hydropip'?'nursery':'tower')+' to '+args.bedName.trim()+' · '+today(args.timezone||'UTC')};
 return {...(['harvest','remove'].includes(args.action)?{nextBedCheck:null}:{}),status:args.action==='harvest'?'harvested':args.action==='remove'?'finished':args.stage};
}
export const updateCropCare=args=>transaction(args,state=>{
 checkVersion(state,args);
 const crop=state.seeds.find(s=>s.id===args.cropId&&!past(s)&&['hydropip_tower','nursery_for_hydropip','raised_bed'].includes(s.plantingLocation));
 if(!crop)fail('That planting is no longer active in this garden.',409);
 if(args.expectedUpdatedAt&&args.expectedUpdatedAt!==crop.updatedAt)fail('This crop changed. Refresh My Crops and review the latest record.',409);
 if(args.confirm!==true||!['stage','bed','check','harvest','remove'].includes(args.action))fail('Confirm the planting change.');
 if(args.action==='stage'&&!cropStages.has(args.stage))fail('Choose a growth stage.');
 if(args.action==='check'&&(crop.plantingLocation==='raised_bed'||!validDay(args.checkDate)))fail('Choose a date to check this crop for a move.');
 if(args.action==='bed'&&(crop.plantingLocation==='raised_bed'||typeof args.bedName!=='string'||!args.bedName.trim()||args.bedName.trim().length>80))fail('Choose a bed name up to 80 characters.');
 const shape=towerShape(state.project.systemProfile);
 if(shape)manualPlan(state);
 else if(crop.towerPositions?.length)fail('Restore the saved tower dimensions before changing these pots.',409);
 else state.plan||={revision:0,shape:null,slots:[],items:[],receipts:{},profileHash:hash(state.project.systemProfile)};
 let updates;
 if(crop.towerPositions?.length){
  const indices=args.positions;
  if(!Array.isArray(indices)||!indices.length||new Set(indices).size!==indices.length||indices.some(i=>!crop.towerPositions.includes(i)))fail('Choose the pots belonging to this crop.');
  updates=changeMappedPlants(state,occupied(state,shape),indices,args);
 }else{
  if(args.positions?.length)fail('This crop has no saved tower pots.',409);
  const saved=normalizeSeed({...crop,...changedCrop(crop,args),updatedAt:new Date().toISOString()});
  state.seeds=state.seeds.map(s=>s.id===crop.id?saved:s);updates=[saved];
 }
 if(shape)refreshClearance(state);
 state.plan.revision++;state.plan.sourceHash=fingerprint(state);
 return {write:true,seeds:updates};
});
function changeMappedPlants(state,owners,indices,args){
 const updates=[],now=new Date().toISOString();
 for(const id of new Set(indices.map(i=>owners.get(i).id))){const crop=state.seeds.find(s=>s.id===id),chosen=crop.towerPositions.filter(i=>indices.includes(i)),rest=crop.towerPositions.filter(i=>!indices.includes(i));
 const perPot=crop.seedsSown===crop.towerPositions.length&&(!crop.seedsSprouted||crop.seedsSprouted===crop.seedsSown);
 // Distribute sprout counts only when each pot is known to have one.
 const sproutsPerPot=perPot&&crop.seedsSprouted===crop.seedsSown;
 const changed=normalizeSeed({...crop,seedsSprouted:rest.length?(sproutsPerPot?chosen.length:null):crop.seedsSprouted,id:rest.length?'seed_'+randomUUID():id,towerPositions:chosen,plantsPlanted:chosen.length,seedsSown:rest.length?(perPot?chosen.length:null):crop.seedsSown,...changedCrop(crop,args),updatedAt:now});
 if(rest.length){const retained=normalizeSeed({...crop,seedsSprouted:sproutsPerPot?rest.length:crop.seedsSprouted,towerPositions:rest,plantsPlanted:rest.length,seedsSown:perPot?rest.length:crop.seedsSown,updatedAt:now});updates.push(retained);state.seeds=state.seeds.map(s=>s.id===id?retained:s);state.seeds.push(changed);}else state.seeds=state.seeds.map(s=>s.id===id?changed:s);
 updates.push(changed);for(const slot of state.plan.slots.filter(s=>chosen.includes(s.index))){if(['remove','bed','harvest'].includes(args.action))clearSlot(slot);else slot.cropId=changed.id;}
 }
 return updates;
}

// A field edit names exact positions. An omitted pot, including one on another
// tower in the same crop record, must never be inferred to be a removal.
function fieldTower(state,args){
 const shape=towerShape(state.project.systemProfile);
 if(!shape||!Number.isInteger(args.tower)||!integer(args.tower,1,shape.towers))fail('Choose a tower in this garden.');
 return shape;
}
function turnoverChanges(state,args,shape){
 const owners=occupied(state,shape),size=shape.levels*shape.pots,first=(args.tower-1)*size;
 const inside=i=>Number.isInteger(i)&&i>=first&&i<first+size;
 const {remove,add}=args;
 if(!Array.isArray(remove)||!Array.isArray(add)||remove.length>size||add.length>size||
    !remove.length&&!add.length)fail('Select the plants to remove or the pots you are planting.');
 if(new Set(remove).size!==remove.length||remove.some(i=>!inside(i)||!owners.has(i)))fail('Select planted pots on this tower only.');
 if(add.some(a=>!inside(a?.index))||new Set(add.map(a=>a.index)).size!==add.length)fail('Select distinct pots on this tower only.');
 if(state.seeds.some(s=>active(s)&&!s.towerPositions?.length))fail('Place all unmapped tower crops in My Crops first.',409);
 const packets=new Map(state.seeds.filter(s=>(s.plantingLocation||'seed_vault')==='seed_vault').map(s=>[s.id,s]));
 const reserved=new Set(state.plan?.slots.filter(s=>['plant_now','plant_later'].includes(s.status)).map(s=>s.index));
 for(const {index,seedId} of add){
  if(!packets.has(seedId))fail('Choose a variety from this garden’s Seed Vault.');
  if(owners.has(index)&&!remove.includes(index))fail('A plant you are keeping is in that pot.',409);
  if(reserved.has(index))fail('That pot is reserved in My tower map. Review the saved plan first.',409);
 }
 if(add.length&&!['direct_sow','transplant'].includes(args.method))fail('Choose seeds or seedlings.');
 return {owners,packets,changes:{remove,add:add.map(({index,seedId})=>({index,seedId})),method:add.length?args.method:'direct_sow'}};
}

// A new, unplanted packet changes the inventory fingerprint but cannot change
// any existing pot. Only carry forward snapshots which matched before the add.
function carryPacket(plan,from,to){
 if(!plan)return;
 if(plan.sourceHash===from)plan.sourceHash=to;
 for(const draft of Object.values(plan.turnoverDrafts||{})){
  if(draft?.fingerprint===from)draft.fingerprint=to;
 }
}
function seedsBeforeUndo(seeds,undo){
 const restored=new Map(undo.seeds.map(s=>[s.id,s]));
 return seeds.filter(s=>!undo.inserted.includes(s.id)).map(s=>restored.get(s.id)||s);
}
export async function addGardenSeed(args){
 const {operationId,seed}=args;
 if(typeof operationId!=='string'||!/^[-\w]{8,100}$/.test(operationId)||Object.hasOwn(Object.prototype,operationId))fail('A save identifier is required.');
 const field=(v,max)=>{
  if(v==null)return '';
  if(typeof v!=='string'||v.trim().length>max)fail('Check the packet details.');
  return v.trim().replace(/\s+/g,' ');
 };
 const crop=field(seed?.crop,80),variety=field(seed?.variety,120),source=field(seed?.source,160);
 const packsOnHand=seed?.packsOnHand??1,plantSpacingInches=seed?.plantSpacingInches??null;
 if(!crop)fail('Enter a crop name.');
 if(!Number.isInteger(packsOnHand)||packsOnHand<1||packsOnHand>999)fail('Enter 1 to 999 packets.');
 if(plantSpacingInches!==null&&(!Number.isFinite(plantSpacingInches)||plantSpacingInches<1||plantSpacingInches>120))fail('Enter mature spacing between 1 and 120 inches.');
 const signature=hash([args.baseRevision,args.fingerprint,crop,variety,source,packsOnHand,plantSpacingInches]);
 const identity=s=>[s.crop,s.variety,s.source].map(v=>String(v||'').trim().replace(/\s+/g,' ').toLowerCase());
 let seedId,reused=false;
 const view=await transaction(args,state=>{
  const receipt=state.plan?.receipts?.[operationId];
  if(receipt){
   if(receipt.packet!==signature||receipt.revision!==state.plan.revision||receipt.after!==fingerprint(state))fail('The garden changed after this save. Reload the map.',409);
   seedId=receipt.seedId;
   return {value:makeView(state)};
  }
  checkVersion(state,args);
  const keys=identity({crop,variety,source});
  const match=state.seeds.find(s=>(s.plantingLocation||'seed_vault')==='seed_vault'&&identity(s).every((v,i)=>v===keys[i]));
  if(match){seedId=match.id;reused=true;return {value:makeView(state)};}
  if(!state.plan)manualPlan(state);
  seedId='seed_'+randomUUID();
  const saved=normalizeSeed({id:seedId,crop,variety,source,packsOnHand,plantSpacingInches,plantingLocation:'seed_vault',status:'on_hand'});
  const plan=state.plan,undo=plan.undo;
  if(undo?.fingerprint===args.fingerprint&&undo.plan){
   const prior={project:state.project,seeds:seedsBeforeUndo(state.seeds,undo)};
   const before=fingerprint(prior);
   prior.seeds.push(saved);
   carryPacket(undo.plan,before,fingerprint(prior));
  }
  state.seeds.push(saved);
  const after=fingerprint(state);
  carryPacket(plan,args.fingerprint,after);
  if(undo?.fingerprint===args.fingerprint){
   undo.fingerprint=after;
   carryPacket({turnoverDrafts:undo.draftEdits},args.fingerprint,after);
  }
  plan.revision++;
  plan.receipts||={};
  plan.receipts[operationId]={packet:signature,seedId,after,revision:plan.revision,at:saved.createdAt};
  return {write:true,draftOnly:true,seeds:[saved]};
 });
 return {view,seedId,reused};
}

// Shared drafts live beside the map, never in crop records. Ignore the date
// until the grower confirms the actual work. Keep the last planting undo.
export const saveTurnoverDraft=args=>transaction(args,state=>{
 checkVersion(state,args);
 const shape=fieldTower(state,args);
 if(args.discard===true){
  if(!state.plan?.turnoverDrafts?.[args.tower])fail('That draft is no longer saved.',409);
  delete state.plan.turnoverDrafts[args.tower];
 }else{
  const {changes}=turnoverChanges(state,args,shape);
  if(!state.plan)manualPlan(state);
  state.plan.turnoverDrafts||={};
  const measurements={};
  const allowed=new Set(['levelSpacingInches','potSpacingInches','towerSpacingInches',...state.seeds.map(s=>s.id)]);
  for(const [key,value] of Object.entries(args.measurements||{})){
   if(!allowed.has(key)||!Number.isFinite(value)||value<1||value>(key==='towerSpacingInches'?240:120))fail('Check the spacing measurements.');
   measurements[key]=value;
  }
  state.plan.turnoverDrafts[args.tower]={...changes,measurements,fingerprint:args.fingerprint,savedAt:new Date().toISOString()};
 }
 // A later draft edit must survive undoing the preceding planting. Bind it
 // to its reviewed snapshot so it will be rechecked if records change.
 if(state.plan.undo){
  state.plan.undo.draftEdits||={};
  state.plan.undo.draftEdits[args.tower]=state.plan.turnoverDrafts[args.tower]||null;
 }
 state.plan.revision++;
 return {write:true,draftOnly:true};
});

export const confirmTurnover=args=>transaction(args,state=>{
 const {operationId}=args;
 if(typeof operationId!=='string'||!/^[-\w]{8,100}$/.test(operationId)||Object.hasOwn(Object.prototype,operationId))fail('A turnover identifier is required.');
 const receipt=state.plan?.receipts?.[operationId];
 const signature=hash([args.tower,args.remove,args.add,args.method,args.date,args.baseRevision,args.fingerprint]);
 if(receipt){
  if(receipt.turnover!==signature)fail('This save was already used for a different change.',409);
  if(receipt.revision!==state.plan.revision)fail('This turnover was already processed and the map changed afterward. Check the latest records.',409);
  return {value:makeView(state)};
 }
 checkVersion(state,args);
 const shape=fieldTower(state,args);
 const {owners,packets,changes:{remove,add}}=turnoverChanges(state,args,shape);
 if(args.confirm!==true||(remove.length&&args.removalsConfirmed!==true)||(add.length&&args.conditionsConfirmed!==true))
  fail('Confirm only the removals and planting you have completed.');
 manualPlan(state);
 delete state.plan.turnoverDrafts?.[args.tower];
 const updates=changeMappedPlants(state,owners,remove,{action:'remove'});
 if(add.length){
  for(const {index,seedId} of add){
   const seed=packets.get(seedId);
   Object.assign(state.plan.slots[index],{status:'plant_now',seedId,crop:seed.crop,variety:seed.variety,manual:true,needsReview:false,spacing:seed.plantSpacingInches});
  }
  // The version above already guards this transaction's before-state.
  state.plan.sourceHash=fingerprint(state);
  const result=plantTowerState({...args,positions:add.map(a=>a.index),fingerprint:state.plan.sourceHash},state);
  updates.push(...result.seeds);
 }else{
  state.plan.sourceHash=fingerprint(state);
  state.plan.revision++;
  state.plan.receipts[operationId]={at:new Date().toISOString(),recordIds:[]};
 }
 // A second tower can have a draft for the same work session. No pots on
 // that tower moved. Recheck spacing against the new neighbors on open.
 for(const pending of Object.values(state.plan.turnoverDrafts||{})){
  if(pending.fingerprint===args.fingerprint)pending.fingerprint=state.plan.sourceHash;
 }
 Object.assign(state.plan.receipts[operationId],{turnover:signature,revision:state.plan.revision});
 refreshClearance(state);
 return {write:true,seeds:updates};
});
export const undoTowerAction=args=>transaction(args,state=>{
 checkVersion(state,args);const undo=state.plan?.undo;if(!undo||undo.id!==args.undoId||undo.fingerprint!==fingerprint(state))fail('Other records changed. Reload and review before making another correction.',409);
 const previous=undo.plan,revision=state.plan.revision+1,receipts=state.plan.receipts;
 state.seeds=seedsBeforeUndo(state.seeds,undo);
 state.plan=previous||{...state.plan,slots:state.plan.slots.map(s=>({...s})),items:[],undo:null};
 if(!previous){const owners=state.plan.shape?occupied(state,state.plan.shape):new Map();for(const slot of state.plan.slots){clearSlot(slot);const c=owners.get(slot.index);if(c)Object.assign(slot,{status:'growing',cropId:c.id,crop:c.crop,variety:c.variety,spacing:c.plantSpacingInches,reason:'Saved planted crop'});}state.plan.sourceHash=fingerprint(state);state.plan.profileHash=hash(state.project.systemProfile);}
 for(const [tower,draft] of Object.entries(undo.draftEdits||{})){
  state.plan.turnoverDrafts||={};
  if(draft)state.plan.turnoverDrafts[tower]=draft;
  else delete state.plan.turnoverDrafts[tower];
 }
 state.plan.revision=revision;state.plan.receipts={...previous?.receipts,...receipts};delete state.plan.undo;
 return{write:true,undoing:true,seeds:undo.seeds,deletedSeedIds:undo.inserted,value:makeView(state)};
});
export async function towerPlanContext(args){const view=await getTowerPlan({...args,subscription:{active:true}});if(!view.plan)return null;return {revision:view.plan.revision,staleProfile:view.stale,shape:view.shape,items:view.plan.items,positionsTruncated:view.plan.slots.filter(s=>s.status!=='available').length>80,positionCounts:view.plan.slots.reduce((counts,s)=>({...counts,[s.status]:(counts[s.status]||0)+1}),{}),positions:view.plan.slots.filter(s=>s.status!=='available').slice(0,80).map(s=>({tower:s.tower,level:s.level,face:s.face,crop:s.crop,status:s.status,reason:s.reason})),meaning:'Planned positions are not planted crops. Only growing positions have a confirmed planting record.'};}
