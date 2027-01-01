import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';
const out=fs.mkdtempSync(path.join(os.tmpdir(),'pip-choice-')),postgres=process.argv.includes('--postgres');
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:postgres?process.env.PIP_TEST_DATABASE_URL:'',PIP_DATABASE_SSL:'false',PIP_MEMORY_FILE:path.join(out,'memory.json'),OPENAI_API_KEY:'',PIP_AI_DISABLED:'true',PIP_BRIDGE_SECRET:'choice-fictional-only',PIP_RATE_LIMIT_MAX:'10000',PIP_ALLOWED_ORIGINS:'http://127.0.0.1:4253',DOTENV_CONFIG_PATH:path.join(out,'no.env')});
const m=await import('./pipMemory.js');if(!postgres)m.resetMemoryForTests();const {app}=await import('./index.js'),{issuePipSession}=await import('./pipAuth.js');const server=await new Promise(r=>{const s=app.listen(4253,'127.0.0.1',()=>r(s))}),base='http://127.0.0.1:4253';
const member={id:'choice-'+Date.now(),name:'Notebook tester'},subscription={active:true,plan:'pip_pro'},token=issuePipSession({member,subscription});let browser;
async function req(url,method='GET',body){const r=await fetch(base+'/api/pip'+url,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()}}
async function ok(url,method,body){const r=await req(url,method,body);assert.ok(r.status<300,JSON.stringify(r));return r.data;}
try {
const p=(await ok('/projects','POST',{type:'existing_system_setup',title:'Calendar only',systemProfile:{}})).project,root='/projects/'+p.id;
for(const key of ['towerCount','plantSites','reservoirGallons','medium','nutrientBrand'])assert.equal(p.systemProfile[key],null,key);
await ok(root+'/reminders/defaults','POST');assert.equal((await ok(root+'/reminders')).reminders.length,0);
const task=(await ok(root+'/reminders','POST',{reminder:{title:'My only task',dueDate:'2026-10-01'}})).reminder;
await ok(root+'/reminders/'+task.id,'DELETE');await ok(root+'/reminders/defaults','POST');assert.equal((await ok(root+'/workspace')).reminders.length,0);
const hp=(await ok('/projects','POST',{type:'hydropip_build',title:'Chosen care tasks',systemProfile:{systemType:'hydropip_tower'}})).project;
const suggestions=(await ok('/projects/'+hp.id+'/reminders/defaults','POST')).suggestions;assert.equal(suggestions.length,2);assert.equal((await ok('/projects/'+hp.id+'/reminders')).reminders.length,0);
let review=(await ok('/projects/'+hp.id+'/action-reviews','POST',{action:{type:'create_reminders',reminders:suggestions},timezone:'America/New_York'})).review;
await ok('/projects/'+hp.id+'/action-reviews/'+review.id+'/apply','POST',{confirm:true,reviewRevision:review.revision});
for(const r of (await ok('/projects/'+hp.id+'/reminders')).reminders)await ok('/projects/'+hp.id+'/reminders/'+r.id,'DELETE');
await ok('/projects/'+hp.id+'/reminders/defaults','POST');assert.equal((await ok('/projects/'+hp.id+'/reminders')).reminders.length,0);
console.log('PASS Defaults are read-only; only reviewed tasks save; deleted tasks stay deleted');
const seed=(await ok(root+'/seeds','POST',{seed:{crop:'Lettuce',variety:'Original',packsOnHand:1}})).seed;
const updated=(await ok(root+'/seeds/'+seed.id,'PATCH',{patch:{variety:'New variety'},expectedUpdatedAt:seed.updatedAt})).seed;
assert.equal((await req(root+'/seeds/'+seed.id,'PATCH',{patch:{variety:'Original',packsOnHand:3},expectedUpdatedAt:seed.updatedAt})).status,409);
const concurrent=await Promise.all([req(root+'/seeds/'+seed.id,'PATCH',{patch:{notes:'device A'},expectedUpdatedAt:updated.updatedAt}),req(root+'/seeds/'+seed.id,'PATCH',{patch:{notes:'device B'},expectedUpdatedAt:updated.updatedAt})]);assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,409]);
review=(await ok(root+'/action-reviews','POST',{action:{type:'planting',planting:{seedId:seed.id,sowDate:'2026-09-01',seedsSown:4,plantingLocation:'hydropip_tower'}},timezone:'UTC'})).review;
await ok(root+'/action-reviews/'+review.id+'/apply','POST',{confirm:true,reviewRevision:review.revision});
const planted=(await ok(root+'/seeds')).seeds.find(s=>s.plantingLocation==='hydropip_tower');assert.equal(planted.sourceSeedId,seed.id);
const transplant=(await ok(root+'/seeds','POST',{seed:{crop:'Basil',plantingLocation:'hydropip_tower',method:'transplant',status:'growing',plantsPlanted:3,plantedAt:'2026-09-02',sourceSeedId:seed.id}})).seed;
const facts=(await ok(root+'/workspace')).rhythm.currentCrops.find(c=>c.seedId===transplant.id);assert.equal(facts.plantsPlanted,3);assert.equal(facts.plantedAt,'2026-09-02');assert.equal(facts.sowDate,null);
await ok('/users/me/preferences','PATCH',{patch:{notebookMode:'custom',workspaceTools:['planner','seeds'],workspaceStartTab:'planner',lastGrowId:p.id}});const prefs=(await ok('/users/me/preferences')).preferences;assert.deepEqual(prefs.workspaceTools,['planner','seeds']);assert.equal(prefs.workspaceStartTab,'planner');
console.log('PASS Stale and concurrent seed saves rejected; planting source preserved; Rhythm includes actual planting facts; account preferences persist');
if(process.argv.includes('--ui')){
 const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');browser=await chromium.launch();
 const errors=[];
 async function device(width,auth=token,who=member){const context=await browser.newContext({viewport:{width,height:900}});await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/pip.html?pro=1');await page.evaluate(d=>window.postMessage(d,location.origin),{type:'HYDROPIP_PIP_SESSION',sessionToken:auth,member:who,subscription});return page;}
 const page=await device(390);await page.locator('[data-pro-panel=planner].active').waitFor();await page.waitForFunction(()=>document.querySelector('#proWorkspaceStatus').textContent.includes('memory ready'));
 assert.equal(await page.locator('[data-pro-page=crops]').isVisible(),false);await page.locator('#notebookAllTools').click();assert.equal(await page.locator('[data-pro-page=crops]').isVisible(),true);
 await page.locator('#proArrangeTabs').click();await page.locator('#notebookStartTab').selectOption('seeds');await page.locator('#proTabOrderForm button[type=submit]').click();await page.locator('#proTabOrderDialog').waitFor({state:'hidden'});
 const second=await device(1280);await second.locator('[data-pro-panel=seeds].active').waitFor();await second.waitForFunction(()=>document.querySelector('#proWorkspaceStatus').textContent.includes('memory ready'));
 assert.equal(await second.locator('[data-pro-page=crops]').isVisible(),false);
 async function layoutSettings() {
   const account = second.locator('[data-pro-page=account]');
   if (!await account.isVisible()) await second.locator('#notebookAllTools').click();
   await account.click();
   const layout = second.locator('[data-rack-key=guidance]');
   if (!await layout.evaluate(box => box.open)) await layout.locator(':scope > summary').click();
 }
 await layoutSettings();
 assert.equal(await second.locator('#notebookGuidanceMode').isVisible(),true);
 assert.deepEqual(await second.locator('#notebookGuidanceMode option').allTextContents(),['Guide me','Full notebook','Custom']);
 await second.locator('#notebookGuidanceMode').selectOption('full');await second.waitForFunction(()=>!document.querySelector('#notebookGuidanceMode').disabled);assert.equal(await second.locator('#notebookAllTools').isVisible(),false);assert.equal(await second.locator('[data-pro-page=crops]').isVisible(),true);

 const notebookUrl=second.url();await second.locator('#proChatLink').click();await second.locator('[data-pro-panel=chat].active #pipInput').waitFor();assert.equal(second.url(),notebookUrl);assert.equal(await second.locator('#notebookGuidance').isVisible(),false);assert.equal(await second.locator('#proFocusPanel').isVisible(),false);
 await second.locator('#pipInput').fill('Unfinished notebook question');await second.locator('[data-pro-page=seeds]').click();assert.equal(await second.locator('#notebookGuidance').isVisible(),false);await second.locator('#proChatLink').click();assert.equal(await second.locator('#pipInput').inputValue(),'Unfinished notebook question');
 await second.locator('#pipInput').fill('How often should I check the pump?');const sent=second.waitForRequest(r=>r.url().endsWith('/api/pip/chat')&&r.method()==='POST');await second.locator('#pipForm button[type=submit]').click();await Promise.race([second.getByRole('button',{name:'Continue',exact:true}).click().catch(()=>{}),second.waitForResponse(r=>r.url().endsWith('/api/pip/chat'))]);assert.equal((await sent).postDataJSON().projectId,p.id);await second.waitForFunction(()=>!document.querySelector('#pipForm button[type=submit]').disabled);
 for(const width of [390,1280]){await second.setViewportSize({width,height:900});assert.equal(await second.locator('#pipInput').isVisible(),true);assert.equal(await second.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);await second.screenshot({path:path.join(out,'notebook-chat-'+width+'.png'),fullPage:true});}
 await second.locator('#proProjectSelect').selectOption(hp.id);await second.waitForFunction(()=>document.querySelector('#proWorkspaceStatus').textContent.includes('memory ready')||document.querySelector('[data-pro-panel=chat]').getAttribute('aria-busy')==='false');await second.locator('#pipInput').fill('How often should I check the pump?');const otherSent=second.waitForRequest(r=>r.url().endsWith('/api/pip/chat')&&r.method()==='POST');await second.locator('#pipForm button[type=submit]').click();await Promise.race([second.getByRole('button',{name:'Continue',exact:true}).click().catch(()=>{}),second.waitForResponse(r=>r.url().endsWith('/api/pip/chat'))]);assert.equal((await otherSent).postDataJSON().projectId,hp.id);await second.waitForFunction(()=>!document.querySelector('#pipForm button[type=submit]').disabled);
 await second.locator('#proProjectSelect').selectOption(p.id);await second.waitForFunction(()=>document.querySelector('[data-pro-panel=chat]').getAttribute('aria-busy')==='false');await second.locator('[data-pro-page=seeds]').click();await second.locator('#proSeedPhotoScan').click();assert.equal(second.url(),notebookUrl);assert.equal(await second.locator('[data-seed-camera]').isVisible(),true);await second.locator('[data-seed-done]').click();await second.locator('[data-pro-page=seeds]').click();console.log('PASS Embedded chat, tab draft preservation, phone/desktop fit, selected grow routing and seed scan entry');
 await layoutSettings();await second.locator('#notebookGuidanceMode').selectOption('guided');await second.waitForFunction(()=>!document.querySelector('#notebookGuidanceMode').disabled);await second.locator('[data-pro-page=rhythm]').click();await second.locator('[data-rack-key=today-other]>summary').click();assert.equal(await second.locator('#proFocusPanel').isVisible(),true);assert.equal(await second.locator('#proFocusTools button').count(),1);await layoutSettings();
 await second.locator('#notebookGuidanceMode').selectOption('custom');await second.waitForFunction(()=>!document.querySelector('#notebookGuidanceMode').disabled);assert.equal(await second.getByRole('checkbox',{name:'Hide My Crops',exact:true}).isChecked(),true);
 for(const box of await second.locator('#notebookHiddenChoices input').all())await box.uncheck();
 await second.getByRole('checkbox',{name:'Hide My Crops',exact:true}).check();await second.locator('#notebookSaveHidden').click();await second.waitForFunction(()=>!document.querySelector('#notebookSaveHidden').disabled);assert.equal(await second.locator('#notebookCustomTools').evaluate(el=>el.open),false);await second.locator('#notebookCustomTools summary').click();assert.equal(await second.getByRole('checkbox',{name:'Hide My Crops',exact:true}).isVisible(),true);assert.equal(await second.getByRole('checkbox',{name:'Hide My Crops',exact:true}).isChecked(),true);await second.locator('#notebookSaveHidden').click();await second.waitForFunction(()=>!document.querySelector('#notebookSaveHidden').disabled);assert.equal(await second.locator('#notebookCustomTools').evaluate(el=>el.open),false);assert.equal(await second.locator('[data-pro-page=crops]').isVisible(),false);
 await second.locator('#notebookAllTools').click();assert.equal(await second.locator('#notebookAllTools').innerText(),'Fewer tools');assert.equal(await second.locator('[data-pro-page=crops]').isVisible(),true);await second.locator('#notebookAllTools').click();assert.equal(await second.locator('[data-pro-page=crops]').isVisible(),false);
 for(const width of [390,1280]){await second.setViewportSize({width,height:900});assert.equal(await second.locator('#notebookTabRow .workspace-tabs').evaluate(e=>getComputedStyle(e).display),'flex');const tops=await second.locator('#notebookTabRow .workspace-tabs .workspace-tab:visible').evaluateAll(nodes=>nodes.map(e=>Math.round(e.getBoundingClientRect().top)));assert.equal(new Set(tops).size,1);assert.equal(await second.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);}
 await second.screenshot({path:path.join(out,'guidance-desktop.png'),fullPage:true});await second.setViewportSize({width:390,height:900});await second.screenshot({path:path.join(out,'guidance-mobile.png'),fullPage:true});
 assert.equal((await ok('/users/me/preferences')).preferences.notebookMode,'custom');
 await second.reload();await second.evaluate(d=>window.postMessage(d,location.origin),{type:'HYDROPIP_PIP_SESSION',sessionToken:token,member,subscription});await second.locator('[data-pro-panel=seeds].active').waitFor();await second.waitForFunction(()=>document.querySelector('#proWorkspaceStatus').textContent.includes('memory ready'));assert.equal(await second.locator('#notebookGuidanceMode').inputValue(),'custom');assert.equal(await second.locator('#notebookCustomTools').evaluate(el=>el.open),false);assert.equal(await second.locator('[data-pro-page=crops]').isVisible(),false);await layoutSettings();assert.equal(await second.locator('#notebookCustomTools summary').isVisible(),true);await second.locator('[data-pro-page=seeds]').click();
 console.log('PASS Three guidance modes, checkbox-to-hide, conditional All tools / Hide tools, one row on phone and desktop, persisted custom settings');

 await second.locator('[data-seed-id="'+seed.id+'"] [data-seed-action=edit]').click();await second.locator('#proSeedForm [name=variety]').fill('My pending edit');
 const latest=(await ok(root+'/seeds')).seeds.find(s=>s.id===seed.id);await ok(root+'/seeds/'+seed.id,'PATCH',{patch:{variety:'Other device'},expectedUpdatedAt:latest.updatedAt});
 await second.locator('#proSeedForm button[type=submit]').click();await second.getByText(/This seed changed on another device/).first().waitFor();assert.equal(await second.locator('#proSeedForm [name=variety]').inputValue(),'My pending edit');
 assert.equal((await ok(root+'/seeds')).seeds.find(s=>s.id===seed.id).variety,'Other device');
 const fresh={id:'new-choice-'+Date.now(),name:'New grower'},freshToken=issuePipSession({member:fresh,subscription}),newPage=await device(390,freshToken,fresh);
 await newPage.locator('#pipProOnboardingDialog').waitFor({state:'visible'});await newPage.locator('#notebookStartTools').click();await newPage.locator('#proTabOrderDialog').waitFor({state:'visible'});await newPage.locator('#proTabOrderCancel').click();
 const freshProjects=await m.listProjects({userId:fresh.id});const freshProject=freshProjects[0];assert.ok(freshProject);for(const key of ['towerCount','plantSites','reservoirGallons','medium','nutrientBrand'])assert.equal(freshProject.systemProfile[key],null,key);assert.equal((await m.listProjectReminders({userId:fresh.id,projectId:freshProject.id})).length,0);
 assert.equal(await newPage.locator('[data-pro-panel=planner]').getAttribute('aria-busy'),'false');
 const guided={id:'guided-choice-'+Date.now(),name:'Guided grower'},guidedPage=await device(390,issuePipSession({member:guided,subscription}),guided);
 await guidedPage.locator('#pipProOnboardingDialog').waitFor({state:'visible'});
 const setup = guidedPage.locator('#pipProOnboardingForm');
 await setup.locator('[name=title]').fill('Retry garden');
 await guidedPage.locator('#pipProOnboardingNext').click();
 await setup.locator('[name=growZone]').selectOption('9');
 await guidedPage.locator('#pipProOnboardingNext').click();
 await setup.locator('[name=currentCrops][value=tomatoes]').check();
 await guidedPage.locator('#pipProOnboardingNext').click();
 await setup.locator('[name=seedPacks]').fill('Basil, 2\nLettuce, 1');
 await guidedPage.locator('#pipProOnboardingNext').click();
 const retries = [];
 await guidedPage.route('**/api/pip/projects', async route => {
   if (route.request().method() !== 'POST') return route.continue();
   retries.push(route.request().postDataJSON().onboarding.requestId);
   if (retries.length === 1) { await route.fetch(); return route.abort(); }
   return route.continue();
 });
 await guidedPage.locator('#pipProOnboardingFinish').click();
 await guidedPage.locator('#pipProOnboardingFeedback').filter({hasText:'retry'}).waitFor();
 await guidedPage.locator('#pipProOnboardingFinish').click();
 await guidedPage.locator('#pipProOnboardingDialog').waitFor({state:'hidden'});
 assert.equal(retries.length,2);assert.equal(retries[0],retries[1]);
 const guidedProjects = await m.listProjects({userId:guided.id});
 assert.equal(guidedProjects.length,1);
 const guidedProject = guidedProjects[0];
 for(const key of ['towerCount','plantSites','reservoirGallons','medium','nutrientBrand'])assert.equal(guidedProject.systemProfile[key],null,key);
 assert.equal((await m.listProjectReminders({userId:guided.id,projectId:guidedProject.id})).length,0);
 const seeds = () => m.listProjectSeeds({userId:guided.id,projectId:guidedProject.id});
 const planted = (await seeds()).filter(item=>item.plantingLocation==='hydropip_tower');
 assert.equal(planted.length,1);
 assert.deepEqual((await seeds()).filter(item=>item.plantingLocation==='seed_vault').map(item=>item.packsOnHand).sort(),[1,2]);
 if (await guidedPage.locator('#pipProCelebrationDialog').isVisible()) await guidedPage.keyboard.press('Escape');
 await guidedPage.locator('[data-pro-page=seeds]').click();
 const vault = guidedPage.locator('#proSeedList');
 await vault.locator('[data-seed-id]').first().waitFor();
 assert.match(await guidedPage.locator('#proSeedPlanted').innerText(), /Tomato/i);
 const missing = guidedPage.locator('[data-seed-shop]').first();
 const link = new URL(await missing.getAttribute('href'));
 assert.equal(link.searchParams.get('tag'),'hydrpip200202-20');
 assert.match(link.searchParams.get('k'), / seeds$/);
 assert.equal(await guidedPage.locator('#proSeedDisclosure').isVisible(),true);
 await vault.locator('[data-seed-action=delete]').first().click();
 const removal = guidedPage.locator('#proSeedRemoveDialog');
 await removal.getByRole('button',{name:'Keep packets'}).click();
 assert.equal((await seeds()).length,3);
 const removed = guidedPage.waitForResponse(response=>response.request().method()==='DELETE');
 await vault.locator('[data-seed-action=delete]').first().click();
 await removal.getByRole('button',{name:'Remove entry'}).click();await removed;
 assert.equal((await seeds()).length,2);
 assert.equal((await seeds()).some(item=>item.id===planted[0].id),true);
 console.log('PASS Dropped setup response replays one complete grow; vault shows growing crops and tagged seed links; removal needs confirmation');
 assert.deepEqual(errors,[]);await page.screenshot({path:path.join(out,'choice-mobile.png'),fullPage:true});console.log('PASS Phone favorites, second-device opening tab, retained stale-edit draft, equipment-free new notebook; '+out);
}
}finally{await browser?.close();await new Promise(r=>server.close(r));await m.closeMemoryForTests();}
