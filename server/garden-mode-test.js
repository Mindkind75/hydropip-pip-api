import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import {gardenBoard,fitMix} from '../assets/js/garden-fit.js';

const out=fs.mkdtempSync(path.join(os.tmpdir(),'hp-garden-'));
const base='http://127.0.0.1:4294';
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'',OPENAI_API_KEY:'',PIP_AI_DISABLED:'true',PIP_MEMORY_FILE:path.join(out,'memory.json'),PIP_BRIDGE_SECRET:'fictional-garden-only',PIP_RATE_LIMIT_MAX:'10000',DOTENV_CONFIG_PATH:path.join(out,'never.env'),PIP_ALLOWED_ORIGINS:base});
const m=await import('./pipMemory.js');
m.resetMemoryForTests();
const {app}=await import('./index.js'),{issuePipSession}=await import('./pipAuth.js');
const member={id:'garden-test'},subscription={active:true},token=issuePipSession({member,subscription});
const server=await new Promise(resolve=>{const s=app.listen(4294,'127.0.0.1',()=>resolve(s));});
async function request(url,body,status=200,auth=token){
 const response=await fetch(base+'/api/pip'+url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const data=await response.json();
 assert.ok(response.status===status||(status===200&&response.status===201),url+' '+response.status+' '+JSON.stringify(data).slice(0,250));
 return data;
}
const version=s=>({baseRevision:s.plan?.revision||0,fingerprint:s.fingerprint});
const positions=(id,...indices)=>indices.map(index=>({index,seedId:id}));
let browser;
try{
 const profile={towerCount:3,levelsPerTower:10,potsPerLevel:4,levelSpacingInches:8,potSpacingInches:11,towerSpacingInches:45,plantSupports:'trellis',areaType:'indoor',onboardingComplete:true};
 const project=(await request('/projects',{title:'Patio garden',type:'hydropip_build',systemProfile:profile})).project;
 const p='/projects/'+project.id,t=p+'/tower-plan';
 const packet=async(crop,variety,plantSpacingInches)=> (await request(p+'/seeds',{seed:{crop,variety,plantSpacingInches,packsOnHand:2,plantingLocation:'seed_vault',towerFitReviewed:true,packetWindowStart:'2020-01-01',packetWindowEnd:'2099-12-31'}})).seed.id;
 const lettuce=await packet('Lettuce','Little Gem',7),basil=await packet('Basil','Genovese',10),chard=await packet('Chard','Ruby Red',12),unknown=await packet('Mint','Spearmint',null);
 const crop=async(name,spacing,indices,status='growing')=>{
  const saved=(await request(p+'/seeds',{seed:{crop:name,status,plantingLocation:'hydropip_tower',plantsPlanted:indices.length,seedsSown:indices.length,seedsSprouted:indices.length,plantSpacingInches:spacing,sowDate:'2026-01-01'}})).seed;
  await request(t+'/map-existing',{...version(await request(t)),cropId:saved.id,positions:indices,confirm:true});return saved.id;
 };
 const greens=await crop('Lettuce',7,[0,1,2,3,5,6,7,12,17,19,21,25,30,31,37,38,40,42]);
 const pepper=await crop('Pepper',12,[28],'harvest_ready');
 const herb=await crop('Basil',10,[15]);
 const getSeeds=async()=> (await request(p+'/seeds')).seeds.sort((a,b)=>a.id.localeCompare(b.id));
 const initial=await getSeeds();
 const before=await request(t+'/level',{...version(await request(t)),tower:3,level:1,quantity:1,seedId:basil,confirm:true});
 const input={tower:1,remove:[0,1,2],add:[...positions(lettuce,0,1),...positions(basil,2)],method:'direct_sow'};
 const start={...version(before),...input};
 const other=issuePipSession({member:{id:'stranger'},subscription});
 await request(t+'/turnover-draft',start,404,other);
 await request(t+'/turnover',start,402,issuePipSession({member,subscription:{active:false}}));
 await request(t+'/turnover-draft',{...start,measurements:{unknown:5}},400);
 // Fail the file replacement, then reload the same grow through the API.
 const rename=fs.renameSync;
 let failures=0;
 const lock=(code,times)=>{fs.renameSync=(src,dst)=>{
  if(dst===process.env.PIP_MEMORY_FILE&&failures++<times)throw Object.assign(Error('Simulated file lock'),{code});
  return rename(src,dst);
 };};
 let saved;
 try{
  lock('ENOSPC',1);
  await request(t+'/turnover-draft',start,500);
  assert.equal(failures,1);
  assert.deepEqual(await request(t),before);
  failures=0;
  if(process.platform==='win32')lock('EPERM',2);
  else fs.renameSync=rename;
  saved=await request(t+'/turnover-draft',{...start,measurements:{[unknown]:8}});
  if(process.platform==='win32')assert.equal(failures,3);
 }finally{fs.renameSync=rename;}
 console.log('PASS Failed writes leave the previous notebook intact and transient Windows locks retry');
 assert.equal(saved.plan.turnoverDrafts[1].measurements[unknown],8);
 assert.deepEqual((await request(t)).plan.turnoverDrafts[1].add,input.add);
 assert.deepEqual(await getSeeds(),initial);
 const save={...input,...version(saved),date:'2026-01-02',operationId:'test-turnover-1',confirm:true,conditionsConfirmed:true,removalsConfirmed:true};
 const send=(overrides,status)=>request(t+'/turnover',{...save,...overrides},status);
 for(const [bad,code=400] of [[{...version(before)},409],[{confirm:false}],[{removalsConfirmed:false}],[{conditionsConfirmed:false}],[{date:'2999-03-05'}],[{method:'maybe'}],[{remove:[40]}],[{remove:[3,3]}],[{remove:[4]}],[{add:positions(basil,40)}],[{add:positions(pepper,0)}],[{add:positions(basil,3)},409],[{tower:3,remove:[],add:positions(lettuce,80)},409],[{add:positions(basil,1,1)}]])await send(bad,code);
 assert.deepEqual(await getSeeds(),initial);
 const after=await send({});
 assert.equal(after.plan.slots[80].seedId,basil);
 assert.equal(after.plan.turnoverDrafts[1],undefined);
 assert.equal(after.stale,false);
 const updated=await getSeeds(),byId=(list,id)=>list.find(s=>s.id===id);
 for(const id of [pepper,herb,lettuce,basil])assert.deepEqual(byId(updated,id),byId(initial,id));
 assert.deepEqual(byId(updated,greens).towerPositions,byId(initial,greens).towerPositions.slice(3));
 assert.equal(byId(updated,greens).sowDate,'2026-01-01');
 assert.equal(updated.reduce((n,c)=>n+(c.seedsSprouted||0),0),initial.reduce((n,c)=>n+(c.seedsSprouted||0),0));
 assert.deepEqual(updated.find(s=>s.status==='finished').towerPositions,[0,1,2]);
 assert.equal(updated.find(s=>s.sourceSeedId===lettuce).seedsSown,2);
 assert.equal(updated.find(s=>s.sourceSeedId===basil).seedsSown,1);
 assert.equal((await send({})).plan.revision,after.plan.revision);
 await send({remove:[2]},409);
 const undo=state=>request(t+'/undo',{...version(state),undoId:state.undoId});
 const restored=await undo(after);
 assert.deepEqual(await getSeeds(),initial);
 await send({},409);
 assert.deepEqual(await getSeeds(),initial);
 const discarded=await request(t+'/turnover-draft',{...version(restored),tower:1,discard:true});
 const secondDraft=await request(t+'/turnover-draft',{...version(discarded),tower:2,remove:[],add:positions(lettuce,41),method:'direct_sow'});
 const cleared=await send({...version(secondDraft),operationId:'test-clear-only',add:[]});
 assert.equal(cleared.plan.turnoverDrafts[2].fingerprint,cleared.fingerprint);
 assert.deepEqual(cleared.plan.turnoverDrafts[2].add,positions(lettuce,41));
 assert.equal(cleared.plan.slots[0].status,'available');
 assert.equal(cleared.plan.slots[40].cropId,greens);
 const afterDrop=await request(t+'/turnover-draft',{...version(cleared),tower:2,discard:true});
 const empty=await undo(afterDrop);
 assert.equal(empty.plan.turnoverDrafts[2],undefined);
 const transplant=await send({...version(empty),operationId:'test-transplant',remove:[],add:positions(basil,4),method:'transplant'});
 assert.equal((await getSeeds()).find(s=>s.sourceSeedId===basil).sowDate,null);
 await undo(transplant);
 assert.deepEqual(await getSeeds(),initial);
 console.log('PASS Draft, account isolation, atomic mixed turnover, cross-tower crop split, dates, reservations, retry, undo, clear-only, transplant and stale device');
 const mix=[{seedId:basil,quantity:3,habit:'upright',light:'bright'},{seedId:chard,quantity:1,habit:'spreading'},{seedId:lettuce,quantity:40}];
 const remove=byId(initial,greens).towerPositions.filter(i=>i<40);
 const fit=fitMix(before,1,remove,[],mix,'A');
 assert.ok(fit.unplaced.length);
 assert.equal(fit.placements[0].seedId,chard);
 assert.equal(fit.placements[0].index,0);
 assert.equal(fit.placements[1].index,36);
 const board=gardenBoard(before,1,remove,fit.placements);
 for(const {index,seedId} of fit.placements){
  assert.ok(board.here(index)&&!board.fixed.has(index));
  assert.equal(board.conflict(index,board.seeds.get(seedId).spacing),undefined);
 }
 assert.ok(fitMix(before,1,[],[],[{seedId:unknown,quantity:1}]).error);
 assert.ok(fitMix({...before,profile:{}},1,[],[],mix).error);
 assert.equal(fitMix({...before,profile:{...profile,towerSpacingInches:3}},1,[],[],mix).placements.length,0);
 console.log('PASS Measured spacing, room for keepers, habit and light preferences, incomplete data and neighboring towers');
 if(process.argv.includes('--ui'))await exerciseBrowser({project,p,t,request,getSeeds,initial,lettuce,basil,pepper,herb});
}finally{
 await browser?.close();
 server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await m.closeMemoryForTests();
}
async function exerciseBrowser({project,p,t,request,getSeeds,initial,lettuce,basil,pepper,herb}){
 const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
 browser=await chromium.launch();
 const images=process.env.PIP_GARDEN_QA_OUTPUT||out;
 fs.mkdirSync(images,{recursive:true});
 const errors=[];
 async function signIn(width,focus='rhythm'){
  const page=await browser.newPage({viewport:{width,height:width===320?660:860},hasTouch:width<760,isMobile:width<760});
  page.setDefaultTimeout(4500);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  await page.goto(base+'/pip.html?pro=1&projectId='+project.id+'&focus='+focus);
  await page.evaluate(data=>window.postMessage({type:'HYDROPIP_PIP_SESSION',...data},location.origin),{sessionToken:token,member,subscription});
  await page.locator('#proProjectSelect').waitFor();
  await page.waitForFunction(()=>document.querySelector('#proWorkspaceStatus').textContent.includes('ready'));
  const dialog=page.locator('dialog.gm'),control=k=>dialog.locator('[data-gm="'+k+'"]'),act=k=>control(k).first().click();
  const input=k=>dialog.locator('[data-input="'+k+'"]');
  async function shot(tag){
   const spill=await page.evaluate(()=>Math.max(document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('dialog.gm[open],.gm-screen,.gm-content')].map(n=>n.scrollWidth-n.clientWidth)));
   assert.ok(spill<2,'Overflow on '+tag+' '+spill);
   await page.screenshot({path:path.join(images,width+'-'+tag+'.png')});
  }
  const start=async()=>{
   await page.locator(width<=760?'.gm-entry .start':'.gm-desktop').click();
   await input('tower').waitFor();
  };
  return {page,dialog,act,control,input,start,shot};
 }
 const direct=await signIn(360,'plant');
 await direct.input('brush').waitFor();
 assert.equal(await direct.dialog.locator('.gm-nav .active').innerText(),'Plant');
 assert.equal(await direct.dialog.locator('.gm-pot.new').count(),0);
 await direct.shot('signed-in-plant');
 await direct.act('step:0');
 assert.equal(await direct.dialog.locator('.gm-pot.kept').count(),18);
 assert.deepEqual(await getSeeds(),initial);
 await direct.page.close();
 const phone=await signIn(390);
 const {page,dialog,act,control,input,shot}=phone;
 await shot('notebook');await phone.start();
 await act('clear');await act('pot:28');await act('pot:15');await act('pot:12');
 assert.equal(await dialog.locator('.gm-pot.kept').count(),3);
 await shot('keepers');
 await act('step:1');await act('mix');await input('bright').selectOption('A');
 for(const [id,q,h] of [[lettuce,9,'compact'],[basil,4,'upright']]){
  await input('mixseed').selectOption(id);
  const k=id===lettuce?0:1;
  await input('quantity:'+k).fill(String(q));await input('habit:'+k).selectOption(h);
 }
 await input('light:1').selectOption('bright');
 await shot('mix');await act('fit');
 assert.equal(await dialog.locator('.gm-pot.new').count(),13);
 assert.equal(await dialog.locator('.gm-pot.clash').count(),0);
 await shot('layout');await act('spacing');await shot('spacing');await act('back');
 await act('step:2');assert.equal(await control('record').isDisabled(),true);
 await shot('review');await act('save');
 await dialog.getByText(/Draft saved/).waitFor();
 assert.deepEqual(await getSeeds(),initial);
 const desktop=await signIn(1270,'crops');
 await desktop.start();await desktop.dialog.getByText(/Opened your shared draft/).waitFor();
 assert.equal(await desktop.dialog.locator('.gm-pot.new').count(),13);
 await desktop.shot('resume');await desktop.act('step:2');await desktop.input('confirm').check();
 await desktop.act('record');await desktop.dialog.getByText('Tower 1 recorded').waitFor();
 await desktop.shot('recorded');
 const planted=await getSeeds();
 for(const id of [pepper,herb,lettuce,basil])assert.deepEqual(planted.find(a=>a.id===id),initial.find(a=>a.id===id));
 assert.equal(planted.filter(s=>s.sourceSeedId).reduce((n,c)=>n+c.seedsSown,0),13);
 await act('step:2');await input('confirm').check();await act('record');
 await dialog.getByText('Check the latest map').waitFor();
 assert.deepEqual(await getSeeds(),planted);
 await desktop.dialog.locator('summary').click();await desktop.act('revert');
 await desktop.dialog.getByText('Previous records restored.').waitFor();
 assert.deepEqual(await getSeeds(),initial);
 await desktop.act('discard');await desktop.act('delete');await desktop.dialog.getByText('Shared draft discarded.').waitFor();
 console.log('PASS Phone to desktop draft, mixed record, stale-phone refusal, undo and shared draft discard');
 await act('retry');await input('tower').selectOption('2');await act('step:1');
 await input('brush').selectOption(lettuce);await act('level:1');
 assert.equal(await dialog.locator('.gm-pot.new').count(),2);
 await act('pot:41');assert.equal(await dialog.locator('.gm-pot.new').count(),1);
 await act('undo');assert.equal(await dialog.locator('.gm-pot.new').count(),2);
 await act('fill');assert.equal(await dialog.locator('.gm-pot.new').count(),38);
 await act('close');await phone.start();assert.equal(await dialog.locator('.gm-pot.new').count(),38);
 await act('note');await act('type:Pest');await input('where').selectOption('1A');
 await input('detail').fill('Aphids on lower leaves');await shot('note');await act('post');
 await dialog.getByText('Note saved in Grow Journal.').waitFor();
 const notes=(await request(p+'/readings')).readings;
 assert.equal(notes.length,1);assert.match(notes[0].cropsGrowing,/Tower 2 · 1A · Lettuce/);assert.equal(notes[0].issuePressure,'Aphids on lower leaves');
 await act('go:log');
 await page.locator('.journal-note').filter({hasText:'Aphids on lower leaves'}).first().waitFor();
 await page.locator('.gm-entry .quick').click();await act('type:Equipment');await input('detail').fill('Pump flow looks even.');
 await act('post');await dialog.getByText('Note saved in Grow Journal.').waitFor();
 assert.equal((await request(p+'/readings')).readings.length,2);
 assert.deepEqual(await getSeeds(),initial);
 const small=await signIn(320);
 await small.start();await small.shot('keep');await small.act('step:1');await small.shot('plant');await small.act('mix');await small.input('mixseed').selectOption(basil);await small.shot('mix');
 const mint=(await request(t)).inventory.find(s=>s.crop==='Mint');
 await small.input('mixseed').selectOption(mint.seedId);await small.act('fit');
 await small.dialog.getByText('Enter the missing spacing in inches.').waitFor();
 await small.dialog.locator('[data-size]').fill('6');await small.act('fit');
 assert.equal(await small.dialog.locator('.gm-pot.new').count(),2);
 await small.act('step:2');await small.act('save');await small.dialog.getByText(/Draft saved/).waitFor();
 const temp=await request(t);
 assert.equal(temp.plan.turnoverDrafts[1].measurements[mint.seedId],6);
 assert.equal(temp.inventory.find(s=>s.seedId===mint.seedId).spacing,null);
 await small.act('spacing');await small.dialog.locator('svg.gm-scale').waitFor();
 // In Wix a tall frame can extend well beyond the phone screen.
 const host=await browser.newPage({viewport:{width:390,height:664}});
 const parent='http://127.0.0.1:4295';
 await host.route('**/*',async r=>{
  const origin=new URL(r.request().url()).origin;
  if(origin===parent)return r.fulfill({contentType:'text/html',body:`<style>body{margin:0}iframe{border:0;width:390px;height:900px}</style><iframe src="${base}/pip.html?embed=1&pro=1&focus=plant"></iframe>`});
  if(origin===base&&r.request().resourceType()==='document'){
   const response=await r.fetch(),headers=response.headers();
   // Allow just this local frame host in the test page's embed policy.
   headers['content-security-policy']=headers['content-security-policy'].replace("frame-ancestors 'self'", "frame-ancestors 'self' "+parent);
   return r.fulfill({response,headers});
  }
  return origin===base?r.continue():r.abort();
 });
 await host.goto(parent);
 const frame=host.frames().find(f=>f.url().startsWith(base));
 host.setDefaultTimeout(6000);
 const sendSession=data=>host.evaluate(({base,data})=>document.querySelector('iframe').contentWindow.postMessage({type:'HYDROPIP_PIP_SESSION',...data},base),{base,data});
 await host.evaluate(()=>window.addEventListener('message',e=>{if(e.data?.type==='HYDROPIP_PIP_LOGIN_REQUEST')window.loginMode=e.data.mode}));
 await sendSession({member:null,sessionToken:null,subscription:{active:false}});
 await frame.locator('#plantLogin').waitFor();
 assert.equal(await frame.locator('#proJoinButton').isVisible(),false);
 assert.equal(await frame.locator('dialog.gm').isVisible(),false);
 await host.screenshot({path:path.join(images,'390-plant-login.png')});
 await frame.locator('#plantLogin').click();
 await host.waitForFunction(()=>window.loginMode==='login');
 const free={active:false,plan:'free_member'};
 await sendSession({member,subscription:free,sessionToken:issuePipSession({member,subscription:free})});
 await frame.locator('#plantAccess').waitFor();
 assert.equal(await frame.locator('dialog.gm').isVisible(),false);
 await sendSession({sessionToken:token,member,subscription});
 await frame.locator('dialog.gm [data-input="brush"]').waitFor();
 assert.equal(await frame.locator('#plantEntrance').isVisible(),false);
 assert.equal(await frame.locator('dialog.gm .gm-nav .active').innerText(),'Plant');
 await host.screenshot({path:path.join(images,'390-plant-open.png')});
 const footer=frame.locator('.gm footer');
 await footer.waitFor();
 for(const height of [664,390]){
  await host.setViewportSize({width:390,height});
  await frame.waitForFunction(h=>parseFloat(document.documentElement.style.getPropertyValue('--embed-visible-bottom'))<=h,height);
  const rect=await footer.boundingBox();
  assert.ok(rect.y>=0&&rect.y+rect.height<=height+1,'Garden toolbar must stay in the visible part of the Wix frame');
 }
 console.log('PASS Garden toolbar in a taller cross-origin frame and resized phone viewport');
 await frame.locator('dialog.gm [data-gm="close"]').click();
 await sendSession({sessionToken:token,member,subscription});
 await frame.locator('.gm-entry .start').waitFor();
 assert.equal(await frame.locator('dialog.gm').isVisible(),false);
 assert.equal(await frame.locator('.gm-pot.new').count(),0);
 assert.deepEqual(await getSeeds(),initial);
 console.log('PASS Plant shortcut for visitors, free members and signed-in growers. No automatic edits or repeat opening.');
 assert.deepEqual(errors,[]);
 console.log('PASS Tower, level and pot edits, tab recovery, pest and equipment notes, journal and phone layouts. Screenshots in '+images);

}
