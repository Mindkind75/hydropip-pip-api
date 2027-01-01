// Fictional garden only. Vision responses are fixtures; review and save use the real API.
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import {createRequire} from 'node:module';
const out=process.env.PIP_SCAN_QA_OUTPUT||fs.mkdtempSync(path.join(os.tmpdir(),'pip-scan-'));
fs.mkdirSync(out,{recursive:true});
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'',OPENAI_API_KEY:'',PIP_AI_DISABLED:'true',PIP_MEMORY_FILE:path.join(out,'memory.json'),PIP_BRIDGE_SECRET:'fictional-scanner-only',PIP_RATE_LIMIT_MAX:'10000',PIP_ALLOWED_ORIGINS:'http://127.0.0.1:4291',DOTENV_CONFIG_PATH:path.join(out,'none.env')});
const m=await import('./pipMemory.js'); m.resetMemoryForTests();
const {app}=await import('./index.js'),{issuePipSession}=await import('./pipAuth.js');
const server=await new Promise(resolve=>{const s=app.listen(4291,'127.0.0.1',()=>resolve(s));});
const base='http://127.0.0.1:4291',member={id:'fictional-packet-batch',name:'Packet tester'},subscription={active:true,plan:'pip_pro'},token=issuePipSession({member,subscription});
async function api(url,method='GET',body){const r=await fetch(base+'/api/pip'+url,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});assert.ok(r.ok,await r.clone().text());return r.json();}
let browser;
try{
  const grow=(await api('/projects','POST',{type:'existing_system_setup',title:'Fictional packet batch',systemProfile:{onboardingComplete:true}})).project;
  const other=(await api('/projects','POST',{type:'existing_system_setup',title:'Other grow',systemProfile:{onboardingComplete:true}})).project;
  const playwright=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
  const engine=process.argv.includes('--webkit') ? playwright.webkit : playwright.chromium;
  browser=await engine.launch();
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  let count=0,fail=false;
  await page.route('**/api/pip/chat',async r=>{
    const body=r.request().postDataJSON();assert.equal(body.projectId,grow.id);assert.ok(body.image.dataUrl.startsWith('data:image/jpeg'));
    if(fail)return r.fulfill({status:503,json:{message:'Fixture: scanner unavailable'}});
    count++;
    const answer='Check the packet label before saving.';
    await m.appendProjectMessage({userId:member.id,projectId:grow.id,conversationId:body.conversationId,role:'user',content:body.message,exchangeId:body.exchangeId});
    await m.appendProjectMessage({userId:member.id,projectId:grow.id,conversationId:body.conversationId,role:'assistant',content:answer,exchangeId:body.exchangeId});
    await r.fulfill({json:{answer,exchange:{id:body.exchangeId,conversationId:body.conversationId,canUndo:false},actions:[{type:'seed_pack_inventory',fromPhoto:true,proposalId:crypto.randomUUID(),items:[{crop:'Basil',variety:'Packet '+count,source:'Fictional seed company',packsOnHand:1}]}]}});
  });
  await page.goto(base+'/pip.html?pro=1&projectId='+grow.id+'&focus=seeds');
  await page.evaluate(data=>window.postMessage(data,location.origin),{type:'HYDROPIP_PIP_SESSION',sessionToken:token,member,subscription});
  await page.waitForFunction(()=>document.querySelector('[data-pro-panel=seeds]').getAttribute('aria-busy')==='false');
  await page.locator('#proSeedPhotoScan').click();
  // A tiny PNG is sufficient to exercise resizing and the photo pipeline.
  const file={name:'packet.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')};
  for(let i=1;i<=15;i++){
    await page.locator('[data-seed-library-input]').setInputFiles(file);
    const review=page.locator('[data-seed-review]');
    await review.getByRole('button',{name:'Review seed pack changes',exact:true}).waitFor();
    assert.equal((await api('/projects/'+grow.id+'/seeds')).seeds.length,i-1,'No automatic write');
    assert.equal(await page.locator('[data-pro-panel=seeds]').isVisible(),true);
    if (i === 1) {
      await review.getByRole('button',{name:'+ Add a missed packet'}).click();
      const extra = review.locator('.seed-review-row').last();
      await review.getByRole('button',{name:'Review seed pack changes',exact:true}).click();
      assert.match(await review.innerText(), /Packet 2 needs a crop/);
      assert.equal(await page.locator('.grow-action-dialog[open]').count(), 0);
      await extra.locator('[name=crop]').fill('Spinach');
      await extra.locator('[name=packsOnHand]').fill('1.5');
      await review.getByRole('button',{name:'Review seed pack changes',exact:true}).click();
      assert.equal(await page.locator('.grow-action-dialog[open]').count(), 0);
      await extra.getByRole('button',{name:'Remove this seed packet'}).click();
    }
    await review.getByRole('button',{name:'Review seed pack changes',exact:true}).click();
    await page.getByRole('button',{name:'Save reviewed changes',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-seed-review]').childElementCount===0);
    await page.locator('.grow-action-dialog').waitFor({state:'hidden'});
    assert.equal((await api('/projects/'+grow.id+'/seeds')).seeds.length,i);
    assert.equal(await page.locator('[data-seed-preview]').isVisible(),false);
    assert.equal(await page.locator('[data-seed-camera]').isEnabled(),true);
  }
  console.log('PASS Fifteen photo/review/save cycles stay in Seed Vault, save once each and clear each saved photo');
  await page.screenshot({path:path.join(out,'seed-vault-phone.png')});
  fail=true;await page.locator('[data-seed-library-input]').setInputFiles(file);
  await page.locator('[data-seed-status]').filter({hasText:'Fixture: scanner unavailable'}).waitFor();
  assert.equal((await api('/projects/'+grow.id+'/seeds')).seeds.length,15);
  assert.equal(await page.locator('[data-seed-camera]').isEnabled(),true);
  await page.locator('[data-seed-manual]').click();
  await page.waitForFunction(()=>document.activeElement === document.querySelector('#proSeedForm [name=crop]'));
  console.log('PASS Incomplete scan rows must be fixed or explicitly removed, and a failed photo offers manual entry');
  fail=false;await page.locator('[data-seed-library-input]').setInputFiles(file);
  await page.locator('[data-seed-review] .seed-review-row').waitFor();
  await page.locator('#proProjectSelect').selectOption(other.id);
  await page.waitForFunction(()=>document.querySelector('.seed-packet-scanner').hidden);
  assert.equal((await api('/projects/'+other.id+'/seeds')).seeds.length,0);
  assert.equal(await page.locator('[data-seed-review]').textContent(),'');
  console.log('PASS Grow switch discards stale photo review without writing to another grow');
  for(const width of [360,390,768]){
    await page.setViewportSize({width,height:844});
    assert.equal(await page.locator('.notebook-ask-pip').evaluate(el=>getComputedStyle(el).position),'static');
    assert.equal(await page.locator('#pipReturnTop').isVisible(),false);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await page.locator('.notebook-ask-pip').click();
  assert.equal(await page.locator('[data-pro-panel=chat]').isVisible(),true);
  assert.deepEqual(errors,[]);
  await page.screenshot({path:path.join(out,'ask-pip-navigation.png')});
  console.log('PASS Top Ask Pip shortcut opens chat; phone and tablet layouts have no floating notebook control or page overflow');
  fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({passed:true,photosSaved:15,widths:[360,390,768]},null,2));
}finally{await browser?.close();await new Promise(r=>server.close(r));await m.closeMemoryForTests();}
