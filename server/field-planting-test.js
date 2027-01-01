import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {createRequire} from 'node:module';
const out=fs.mkdtempSync(path.join(os.tmpdir(),'hp-field-'));
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'',OPENAI_API_KEY:'',PIP_AI_DISABLED:'true',PIP_MEMORY_FILE:path.join(out,'memory.json'),DOTENV_CONFIG_PATH:path.join(out,'none.env'),PIP_BRIDGE_SECRET:'fictional-field-test',PIP_ALLOWED_ORIGINS:'http://127.0.0.1:4291'});
const m=await import('./pipMemory.js');m.resetMemoryForTests();const {app}=await import('./index.js'),{issuePipSession}=await import('./pipAuth.js');
const member={id:'field-tester'},subscription={active:true},token=issuePipSession({member,subscription}),other=issuePipSession({member:{id:'not-owner'},subscription});
const server=await new Promise(resolve=>{const s=app.listen(4291,'127.0.0.1',()=>resolve(s));}),base='http://127.0.0.1:4291';let browser;
async function req(url,body,auth=token){const r=await fetch(base+'/api/pip'+url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return{status:r.status,data:await r.json()};}
async function ok(url,body){const r=await req(url,body);assert.ok(r.status<300,JSON.stringify(r));return r.data;}
try{
 const project=(await ok('/projects',{type:'hydropip_build',title:'Field garden',systemProfile:{towerCount:2,levelsPerTower:3}})).project,p='/projects/'+project.id;
 const seed=(await ok(p+'/seeds',{seed:{crop:'Basil',variety:'Genovese',plantingLocation:'seed_vault',packsOnHand:1}})).seed;
 const before=await ok(p+'/tower-plan');const proposal=await ok(p+'/tower-plan/field-review',{tower:2,level:3,crop:'Basil',method:'transplant'});
 assert.equal((await ok(p+'/tower-plan')).fingerprint,before.fingerprint);assert.equal((await ok(p+'/tower-plan')).plan,null);assert.equal(proposal.review.quantity,4);assert.equal(proposal.review.input.seedId,seed.id);
 const payload={...proposal.review.input,operationId:'field-test-plant-1',confirm:true,conditionsConfirmed:true};
 assert.equal((await req(p+'/tower-plan/field-plant',{...payload,confirm:false})).status,400);assert.equal((await ok(p+'/tower-plan')).plan,null);
 const planted=await ok(p+'/tower-plan/field-plant',payload);assert.equal(planted.existing.length,1);assert.deepEqual(planted.existing[0].positions,[20,21,22,23]);
 const replay=await ok(p+'/tower-plan/field-plant',payload);assert.equal(replay.existing.length,1);assert.equal(replay.plan.revision,planted.plan.revision);
 assert.equal((await req(p+'/tower-plan/field-review',{tower:2,level:3,crop:'Basil',method:'transplant'})).status,409);
 assert.equal((await req(p+'/tower-plan/field-review',{tower:3,level:1,crop:'Basil',method:'transplant'})).status,400);
 assert.equal((await req(p+'/tower-plan/field-review',{tower:1,level:1,crop:'Basil'})).status,400);
 assert.equal((await req(p+'/tower-plan/field-review',{tower:1,level:1,crop:'Basil',method:'transplant'},other)).status,404);
 const stale=(await ok(p+'/tower-plan/field-review',{tower:1,level:1,crop:'Basil',method:'transplant'})).review;
 const second=(await ok(p+'/tower-plan/field-review',{tower:1,level:2,crop:'Basil',method:'direct_sow'})).review;
 await ok(p+'/tower-plan/field-plant',{...second.input,operationId:'field-test-plant-2',confirm:true,conditionsConfirmed:true});
 assert.equal((await req(p+'/tower-plan/field-plant',{...stale.input,operationId:'field-test-stale-1',confirm:true,conditionsConfirmed:true})).status,409);
 await ok(p+'/seeds',{seed:{crop:'Basil',variety:'Thai',plantingLocation:'seed_vault',packsOnHand:1}});
 assert.equal((await req(p+'/tower-plan/field-review',{tower:1,level:1,crop:'Basil',method:'transplant'})).status,400);
 console.log('PASS Read-only review, atomic planting, retry deduplication, occupied levels, method clarification, variety ambiguity, stale review and account isolation');
 if(process.argv.includes('--ui')){
  const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');browser=await chromium.launch();const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  await page.goto(base+'/pip.html?pro=1&projectId='+project.id+'&focus=crops');await page.evaluate(data=>window.postMessage({type:'HYDROPIP_PIP_SESSION',...data},location.origin),{sessionToken:token,member,subscription});
  await page.locator('#towerPlanner>summary').click();await page.getByText('Optional planting suggestions',{exact:true}).click();await page.getByRole('button',{name:'Plant a whole level with Pip',exact:true}).click();await page.getByText('Choose the level you’re working on.',{exact:true}).waitFor();
  const field=page.locator('.garden-field');await field.getByRole('button',{name:'Level 1 · Ready to plant',exact:true}).click();await field.getByLabel('What are you planting?').selectOption(seed.id);await field.getByLabel('Seeds or seedlings?').selectOption('transplant');
  const count=(await ok(p+'/tower-plan')).existing.length;await field.getByRole('button',{name:'Review this level',exact:true}).click();await field.getByText('Ready to record?',{exact:true}).waitFor();assert.equal((await ok(p+'/tower-plan')).existing.length,count);
  await field.getByRole('button',{name:'Yes, record this planting',exact:true}).click();await field.getByText('4 plants recorded this visit · 1 level',{exact:true}).waitFor();assert.equal((await ok(p+'/tower-plan')).existing.length,count+1);
  await page.screenshot({path:path.join(out,'field-phone.png'),fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);assert.deepEqual(errors,[]);
  await page.setViewportSize({width:1280,height:900});await field.screenshot({path:path.join(out,'field-desktop.png')});
  console.log('PASS Phone field map, review without a write, confirmed level planting, real saved tally and desktop layout');console.log('Screenshots: '+out);
 }
}finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await m.closeMemoryForTests();}
