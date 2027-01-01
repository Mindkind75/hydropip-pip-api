import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {createRequire} from 'node:module';
const out=fs.mkdtempSync(path.join(os.tmpdir(),'hp-reset-'));Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'',OPENAI_API_KEY:'',PIP_AI_DISABLED:'true',PIP_MEMORY_FILE:path.join(out,'memory.json'),DOTENV_CONFIG_PATH:path.join(out,'none.env'),PIP_BRIDGE_SECRET:'fictional-reset-secret',PIP_ALLOWED_ORIGINS:'http://127.0.0.1:4292'});
const postgres=process.argv.includes('--postgres');if(postgres){if(!process.env.PIP_TEST_DATABASE_URL)throw Error('An isolated PIP_TEST_DATABASE_URL is required.');process.env.DATABASE_URL=process.env.PIP_TEST_DATABASE_URL;process.env.PIP_DATABASE_SSL='false';}
const m=await import('./pipMemory.js');if(!postgres)m.resetMemoryForTests();const {app}=await import('./index.js'),{issuePipSession}=await import('./pipAuth.js');
const member={id:'reset-tester'},subscription={active:true},token=issuePipSession({member,subscription});const server=await new Promise(resolve=>{const s=app.listen(4292,'127.0.0.1',()=>resolve(s));});
async function req(url,body){const r=await fetch('http://127.0.0.1:4292/api/pip'+url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return{status:r.status,data:await r.json()};}
async function ok(url,body){const r=await req(url,body);assert.ok(r.status<300,JSON.stringify(r));return r.data;}const ver=s=>({baseRevision:s.plan?.revision||0,fingerprint:s.fingerprint});
try{
 const garden=(await ok('/projects',{type:'hydropip_build',title:'Reset test garden',systemProfile:{towerCount:4,levelsPerTower:10}})).project,p='/projects/'+garden.id;
 const packet=(await ok(p+'/seeds',{seed:{crop:'Lettuce',variety:'Green leaf',packsOnHand:3,plantingLocation:'seed_vault'}})).seed;
 const peppers=(await ok(p+'/seeds',{seed:{crop:'Pepper',variety:'Mature red',plantsPlanted:2,status:'harvest_ready',plantingLocation:'hydropip_tower'}})).seed;
 let state=await ok(p+'/tower-plan');state=await ok(p+'/tower-plan/map-existing',{...ver(state),cropId:peppers.id,positions:[148,149],confirm:true});
 const basil=(await ok(p+'/seeds',{seed:{crop:'Basil',plantsPlanted:4,status:'growing',plantingLocation:'hydropip_tower'}})).seed;state=await ok(p+'/tower-plan');state=await ok(p+'/tower-plan/map-existing',{...ver(state),cropId:basil.id,positions:[0,1,2,3],confirm:true});
 const command={crop:'Lettuce',method:'direct_sow',keep:{tower:4,level:8,crop:'pepper',count:2}};
 const original=(await ok(p+'/seeds')).seeds,pepperBefore=original.find(s=>s.id===peppers.id);
 const review=(await ok(p+'/tower-plan/reset-review',command)).review;assert.equal(review.quantity,158);assert.deepEqual(review.keptPositions,[148,149]);assert.match(review.readback,/pots A and B/);assert.equal(review.removedCount,4);assert.deepEqual((await ok(p+'/seeds')).seeds,original);
 assert.equal((await req(p+'/tower-plan/reset-review',{...command,keep:{...command.keep,count:1}})).status,400);
 assert.equal((await req(p+'/tower-plan/reset-review',{...command,keep:{...command.keep,level:7}})).status,400);
 const operation={...review.input,operationId:'reset-exact-request',confirm:true,conditionsConfirmed:true,resetConfirmed:true};
 assert.equal((await req(p+'/tower-plan/reset-plant',{...operation,resetConfirmed:false})).status,400);assert.deepEqual((await ok(p+'/seeds')).seeds,original);
 const planted=await ok(p+'/tower-plan/reset-plant',operation),all=(await ok(p+'/seeds')).seeds;
 assert.deepEqual(all.find(s=>s.id===peppers.id),pepperBefore);assert.equal(all.find(s=>s.id===basil.id).status,'finished');assert.equal(all.find(s=>s.id===packet.id).packsOnHand,3);
 const lettuce=all.find(s=>s.sourceSeedId===packet.id);assert.equal(lettuce.seedsSown,158);assert.equal(lettuce.status,'sown');assert.ok(!lettuce.towerPositions.includes(148)&&!lettuce.towerPositions.includes(149));assert.equal(planted.plan.slots.filter(s=>s.status==='growing').length,160);
 const replay=await ok(p+'/tower-plan/reset-plant',operation);assert.equal(replay.plan.revision,planted.plan.revision);assert.deepEqual((await ok(p+'/seeds')).seeds,all);
 await ok(p+'/tower-plan/undo',{...ver(planted),undoId:planted.undoId});assert.deepEqual((await ok(p+'/seeds')).seeds,original);
 const stale=(await ok(p+'/tower-plan/reset-review',command)).review;await ok(p+'/seeds',{seed:{crop:'Mint',plantingLocation:'seed_vault',packsOnHand:1}});assert.equal((await req(p+'/tower-plan/reset-plant',{...stale.input,operationId:'stale-reset-command',confirm:true,conditionsConfirmed:true,resetConfirmed:true})).status,409);
 if(process.argv.includes('--ui')){
  const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright'),browser=await chromium.launch();try{
   const page=await browser.newPage({viewport:{width:390,height:844}}),base='http://127.0.0.1:4292';await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   await page.goto(base+'/pip.html?pro=1&projectId='+garden.id+'&focus=crops');await page.evaluate(data=>window.postMessage({type:'HYDROPIP_PIP_SESSION',...data},location.origin),{sessionToken:token,member,subscription});await page.locator('#towerPlanner>summary').click();await page.getByText('Optional planting suggestions',{exact:true}).click();await page.getByRole('button',{name:'Plant a whole level with Pip',exact:true}).click();await page.getByText('Choose the level you’re working on.',{exact:true}).waitFor();
   const fresh=(await ok(p+'/tower-plan/reset-review',command)).review;await page.evaluate(value=>document.dispatchEvent(new CustomEvent('hydropip:field-review',{detail:value})),{...fresh,operationId:'browser-reset-operation'});
   const field=page.locator('.garden-field');await field.getByRole('heading',{name:'Review all tower changes',exact:true}).waitFor();assert.equal((await ok(p+'/seeds')).seeds.find(s=>s.id===basil.id).status,'growing');
   await field.getByRole('button',{name:'Confirm this tower reset',exact:true}).click();await field.getByText('Tower reset saved. The plants you kept are unchanged.',{exact:true}).waitFor();assert.deepEqual((await ok(p+'/seeds')).seeds.find(s=>s.id===peppers.id),pepperBefore);await field.getByText('158 plants recorded this visit · 40 levels',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
   console.log('PASS Phone review shows the whole reset, requires explicit confirmation, preserves peppers and reports forty updated levels');
  }finally{await browser.close();}
 }
 console.log('PASS Exact user request: read-only review, preserve mature peppers and identities, 158 lettuce seeds, retire other plantings, packet counts, idempotency, undo, ambiguity and stale-device protection');
}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await m.closeMemoryForTests();}
