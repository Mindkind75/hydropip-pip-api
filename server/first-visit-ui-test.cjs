// Cross-origin host integration, public cost preview, and first-question regressions.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),host='https://www.hydropip.com',child='https://hydropip-pip-api.onrender.com';
(async()=>{const {estimateBuild}=await import('./pipTools.js');const browser=await chromium.launch();try{
 for(const width of [320,390,750,1440]){
  const height=width===750?390:664,context=await browser.newContext({viewport:{width,height}}),events=[],questions=[],errors=[];
  await context.route('**/*',async route=>{const u=new URL(route.request().url());
   if(u.origin===host){const home=u.pathname==='/',src=home?'/home.html?embed=1':'/pip.html'+u.search;return route.fulfill({contentType:'text/html',body:'<html><head><style>body{margin:0}section{min-height:'+(home?9400:720)+'px;display:grid}section>div{display:grid}#comp-frame{width:379px;height:'+(home?9400:720)+'px;position:relative}iframe{width:100%;height:100%;border:0}</style><script>'+fs.readFileSync(root+'/assets/js/wix-embed-host.js','utf8')+'</script><script>'+fs.readFileSync(root+'/assets/js/wix-attribution-host.js','utf8')+'</script></head><body><section><div><div id="comp-frame"><iframe src="'+child+src+'"></iframe></div></div></section><footer id="comp-msamze6g">Footer</footer></body></html>'})}
   if(u.origin!==child)return route.abort();
   if(u.pathname.startsWith('/api/')){if(u.pathname.endsWith('/conversions'))events.push(route.request().postDataJSON().event);if(u.pathname.endsWith('/chat')){questions.push(route.request().postDataJSON());return route.fulfill({json:{answer:'Start with your preferred crops. Will your towers be indoors or outdoors?'}})}return route.fulfill({json:{projects:[],preferences:{},ai:true,photoAllowance:{remaining:5}}})}
   let name=u.pathname;if(!path.extname(name))name+='.html';const file=path.resolve(root,'.'+name);if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});return route.fulfill({path:file});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(host+'/?utm_source=qa_regression&utm_medium=test');let frame=page.frames().find(f=>f.url().startsWith(child));await frame.locator('.hero .gold').waitFor();await page.waitForTimeout(300);assert.doesNotMatch(await frame.locator('.hero').innerText(),/\$\s*\d/,'The opening section should introduce the system before showing prices');
  let box=await page.locator('iframe').boundingBox();assert.ok(Math.abs(box.width-width)<2,'Host should fill the available width');const bodyHeight=await frame.evaluate(()=>document.body.scrollHeight);assert.ok(Math.abs(box.height-bodyHeight)<5,'Host height should follow the shortened content');assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight)<bodyHeight+80,'Old Wix section minimum height must not leave blank space');
  assert.equal(await frame.locator('[data-continue-build]').getAttribute('href'),'https://www.hydropip.com/pip?pro=login&return=track');
  await frame.evaluate(()=>window.dispatchEvent(new MessageEvent('message',{origin:'https://unrelated.example',source:parent,data:{type:'HYDROPIP_HOME_SESSION',member:{id:'wrong',name:'Wrong'}}})));
  assert.equal(await frame.locator('[data-member-label]').innerText(),'Sign in');
  await page.evaluate(child=>document.querySelector('iframe').contentWindow.postMessage({type:'HYDROPIP_HOME_SESSION',member:{id:'fictional-home',name:'Fictional grower'}},child),child);
  await frame.locator('.navTrack').filter({hasText:'Open saved checklist'}).waitFor({state:'attached'});
  assert.equal(await frame.locator('[data-continue-build]').getAttribute('href'),'https://www.hydropip.com/track-my-build');
  if(process.env.PIP_BATCH_QA_OUTPUT){fs.mkdirSync(process.env.PIP_BATCH_QA_OUTPUT,{recursive:true});await page.screenshot({path:path.join(process.env.PIP_BATCH_QA_OUTPUT,'home-'+width+'.png')});await page.screenshot({path:path.join(process.env.PIP_BATCH_QA_OUTPUT,'home-full-'+width+'.png'),fullPage:true});}
  // An unrelated origin must not replace the real campaign attribution.
  await frame.evaluate(()=>window.dispatchEvent(new MessageEvent('message',{origin:'https://unrelated.example',source:parent,data:{type:'HYDROPIP_ATTRIBUTION',fields:{utm_source:'wrong'}}})));
  assert.match(await frame.locator('.hero h1').innerText(),/Your grow,\s+all in one place/);await frame.locator('[data-hp-event=primary_build_cta_clicked]').first().click();await page.waitForURL('**/track-start?**');assert.equal(new URL(page.url()).searchParams.get('utm_source'),'qa_regression');await page.locator('.parts-preview summary').click();await page.locator('#previewRows tr').first().waitFor();
  for(const count of [1,2,4]){await page.selectOption('#previewTowers',String(count));const expected=estimateBuild({towerCount:count});assert.equal(await page.locator('[data-build-price]').textContent(),'Full parts-list estimate: $'+expected.total.typical);assert.equal(await page.locator('#previewRows tr').count(),expected.items.length)}
  if(width===390){
    const partsUrl='**/data/build-items.json*';
    await page.route(partsUrl,route=>route.fulfill({status:503,body:'Unavailable'}));
    await page.reload();
    await page.getByRole('button',{name:'Retry parts list'}).waitFor();
    assert.equal(await page.locator('#previewTowers').isDisabled(),true);
    const selected=await page.locator('#previewTowers').inputValue();
    await page.unroute(partsUrl);
    await page.getByRole('button',{name:'Retry parts list'}).click();
    await page.waitForFunction(()=>!document.querySelector('#previewTowers').disabled);
    assert.equal(await page.locator('#previewTowers').inputValue(),selected);
    assert.equal(await page.getByRole('button',{name:'Retry parts list'}).isVisible(),false);
    const programsUrl='**/api/pip/nutrient-programs';
    const token=Buffer.from(JSON.stringify({sub:'fictional-member'})).toString('base64url')+'.fixture';
    await page.route(programsUrl,route=>route.fulfill({status:503,body:'Unavailable'}));
    await page.goto(child+'/nutrient-calculator.html#session='+token);
    await page.getByRole('button',{name:'Retry loading programs'}).waitFor();
    assert.equal(await page.locator('#nutrientForm button[type=submit]').isDisabled(),true);
    const {nutrientProgramsForSubscription}=await import('./nutrientPrograms.js');
    await page.unroute(programsUrl);
    await page.route(programsUrl,route=>route.fulfill({json:nutrientProgramsForSubscription({active:true})}));
    await page.getByRole('button',{name:'Retry loading programs'}).click();
    await page.waitForFunction(()=>!document.querySelector('#nutrientForm').inert);
    await page.locator('#nutrientForm button[type=submit]').click();
    await page.getByRole('button',{name:'Print this mix'}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Retry loading programs'}).isVisible(),false);
    console.log('PASS catalog and nutrient program retry at 390px');
  }
  assert.ok(events.some(e=>e.eventName==='primary_build_cta_clicked'&&e.utmSource==='qa_regression'));
  await page.goto(host+'/pip?start=grow');frame=page.frames().find(f=>f.url().startsWith(child));await frame.locator('.pip-starters button').first().waitFor();await frame.locator('.pip-starters button').first().click();await frame.locator('#pipLog .msg.pip').filter({hasText:'Will your towers be indoors or outdoors?'}).waitFor();assert.equal(questions.length,1);assert.ok(questions[0].message.includes('leafy greens'));assert.equal(await frame.locator('.pip-starters').count(),0);
  const send=frame.locator('#pipForm button[type=submit]');box=await send.boundingBox();assert.ok(box.y>=0&&box.y+box.height<=height+1,'Send must fit the host viewport');
  if(width===390){await page.setViewportSize({width,height:380});await page.waitForTimeout(250);box=await send.boundingBox();if(box.y+box.height>381)console.log(JSON.stringify({box,host:await page.locator('iframe').evaluate(e=>({r:e.getBoundingClientRect().toJSON(),v:visualViewport.height})),child:await frame.evaluate(()=>({h:innerHeight,v:visualViewport.height,root:getComputedStyle(document.documentElement).getPropertyValue('--embed-visible-bottom'),els:[...document.querySelectorAll('.pip-app,.log,.ask,.chat,.chat-head')].map(e=>({c:e.className,r:e.getBoundingClientRect().toJSON(),min:getComputedStyle(e).minHeight,height:getComputedStyle(e).height,grid:getComputedStyle(e).gridTemplateRows}))}))}));assert.ok(box.y+box.height<=381,'Send must remain visible in a shortened keyboard viewport');await page.setViewportSize({width,height})}
  await page.goto(host+'/pip?pro=1');frame=page.frames().find(f=>f.url().startsWith(child));await frame.locator('.pro-entry-price').waitFor({state:'visible',timeout:10000});box=await frame.locator('.pro-entry-price').boundingBox();assert.ok(box.y<height,'Pro price must appear on entry');const entryTime=await frame.evaluate(()=>performance.timeOrigin);const firstTab=await frame.locator('[data-preview-page]').first().boundingBox();assert.ok(firstTab.width<200,'Preview must show multiple tool choices');await frame.getByRole('link',{name:'Compare plans',exact:true}).click();await page.waitForTimeout(400);assert.equal(await frame.evaluate(()=>performance.timeOrigin),entryTime,'An in-page jump must preserve the document');assert.ok(await frame.locator('#proCompare').evaluate(e=>e.getBoundingClientRect().top)<height);assert.deepEqual(errors,[]);if(width===390){
    await page.evaluate(()=>window.accountRequests=[]);
    await page.evaluate(()=>window.addEventListener('message',event=>{
      if(event.data?.type==='HYDROPIP_PIP_LOGIN_REQUEST')window.accountRequests.push(event.data.mode);
    }));
    await frame.locator('#proJoinButton').click();
    await page.waitForFunction(()=>window.accountRequests.includes('pro'));
    await page.evaluate(child=>document.querySelector('iframe').contentWindow.postMessage({type:'HYDROPIP_CHECKOUT_INCOMPLETE'},child),child);
    await frame.getByRole('button',{name:'Return to HydroPip'}).click();
    await frame.locator('.pro-actions [data-account-action="login"]').click();
    await frame.locator('.pro-actions [data-account-action="signup"]').click();
    await page.waitForFunction(()=>window.accountRequests.length===3);
    assert.deepEqual(await page.evaluate(()=>window.accountRequests),['pro','login','signup']);
    await frame.locator('#proJoinButton').click();
    await page.waitForFunction(()=>window.accountRequests.filter(mode=>mode==='pro').length===2);
    // The released legacy Wix bridge navigates back to its Pro landing on failure.
    await page.goto(host+'/pip?pro=1');
    frame=page.frames().find(f=>f.url().startsWith(child));
    await frame.locator('#proJoinButton').waitFor({state:'attached'});
    await page.evaluate(child=>document.querySelector('iframe').contentWindow.postMessage({type:'HYDROPIP_PIP_SESSION',member:null,subscription:{active:false,plan:'visitor'}},child),child);
    await frame.getByRole('link',{name:'Check My Subscriptions'}).waitFor();
    await frame.getByRole('button',{name:'Return to HydroPip'}).click();
    await page.goto(child+'/pip.html?pro=1&projectId=fictional-grow');
    await page.locator('#proJoinButton').click();
    await page.waitForURL(host+'/pip?**');
    const handoff=new URL(page.url());
    assert.equal(handoff.searchParams.get('pro'),'checkout');
    assert.equal(handoff.searchParams.get('projectId'),'fictional-grow');
    console.log('PASS payment recovery, distinct account actions, standalone handoff');
  }
  console.log('PASS host, attribution, public preview, Pip starter, and Pro entry at '+width+'px');await context.close();
 }
}finally{await browser.close()}})().catch(error=>{console.error(error);process.exitCode=1});
