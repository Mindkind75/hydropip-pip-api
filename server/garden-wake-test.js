import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// Simulate the production origins without any external traffic or sign-in.
// The frame itself has no wake permission, matching the observed Wix behavior.
export async function checkGardenWake(browser,images){
 const root=fileURLToPath(new URL('../',import.meta.url));
 const outer='https://www.hydropip.com',inner='https://hydropip-pip-api.onrender.com';
 const ctx=await browser.newContext({viewport:{width:320,height:660},hasTouch:true,isMobile:true,serviceWorkers:'block'});
 const page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 ctx.setDefaultTimeout(5500);
 const meta='<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}iframe{border:none}</style>';
 const child=meta+`<link rel="stylesheet" href="/assets/css/garden-mode.css">
  <div class="workspace-navigation"><div class="project-switcher"></div></div>
  <div class="crop-actions"></div>
  <script type="module">
   import {initGardenMode} from '/assets/js/garden-mode.js';
   initGardenMode({context:()=>({member:'fixture',project:'one',title:'My garden'}),
    request:async()=>({shape:null,inventory:[],existing:[],readings:[]})});
  </script>`;
 const html=meta+`<div id="comp-fixture"><iframe allow="microphone ${inner}; screen-wake-lock ${inner}" src="${inner}/pip.html"></iframe></div>
  <script src="${inner}/assets/js/wix-embed-host.js"></script>`;
 await ctx.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin===outer&&url.pathname==='/pip')return route.fulfill({contentType:'text/html',body:html});
  if(url.origin!==inner)return route.abort();
  if(url.pathname==='/pip.html')return route.fulfill({contentType:'text/html',headers:{'Permissions-Policy':'screen-wake-lock=()'},body:child});
  if(!url.pathname.startsWith('/assets/'))return route.abort();
  const file=path.resolve(root,'.'+url.pathname);
  return file.startsWith(root)&&fs.existsSync(file)?route.fulfill({path:file}):route.abort();
 });
 try{
  await page.goto(outer+'/pip');
  const frame=page.frames().find(f=>f.url().startsWith(inner));
  const open=()=>frame.locator('.gm-desktop').click();
  const close=()=>frame.locator('[data-gm="close"]').click();
  const toggle=()=>frame.locator('.gm-awake').click();
  const state=s=>frame.locator('.gm-awake[data-state="'+s+'"]').waitFor();
  const hidden=async(value)=>{
   for(const f of [page,frame])await f.evaluate(h=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:h});
    document.dispatchEvent(new Event('visibilitychange'));
   },value);
  };
  await page.evaluate(useNative=>{
   const native=useNative?navigator.wakeLock.request.bind(navigator.wakeLock):async()=>{
    const lock=new EventTarget();lock.released=false;
    lock.release=async()=>{lock.released=true;lock.dispatchEvent(new Event('release'))};
    return lock;
   };
   window.locks=[];window.calls=0;
   navigator.wakeLock.request=async type=>{
    window.calls++;
    if(window.failLock)throw new DOMException('Low battery','NotAllowedError');
    const lock=await native(type);
    window.locks.push(lock);
    if(window.delayLock)await new Promise(resolve=>window.deliver=resolve);
    return lock;
   };
  },process.env.PIP_WAKE_NATIVE==='1');
  const released=()=>page.waitForFunction(()=>window.locks.every(lock=>lock.released));
  assert.equal(await page.evaluate(()=>window.calls),0);
  await open();await state('active');
  assert.equal(await page.evaluate(()=>window.locks.filter(l=>!l.released).length),1);
  await page.screenshot({path:path.join(images,'320-awake.png')});
  await toggle();await state('off');await released();
  await hidden(true);await hidden(false);
  await close();await open();await state('off');
  assert.equal(await page.evaluate(()=>window.calls),1);
  await toggle();await state('active');
  await hidden(true);await released();await hidden(false);await state('active');
  assert.equal(await page.evaluate(()=>window.calls),3);
  await page.evaluate(()=>window.locks.at(-1).release());await state('paused');
  await page.evaluate(()=>window.failLock=true);
  await toggle();await page.waitForFunction(()=>window.calls===4);await state('paused');
  await page.evaluate(()=>window.failLock=false);
  await toggle();await state('active');await close();await released();
  await page.evaluate(()=>window.delayLock=true);
  await open();await page.waitForFunction(()=>Boolean(window.deliver));
  await page.evaluate(()=>window.addEventListener('message',function tick(e){
   if(e.data?.type==='HYDROPIP_GARDEN_WAKE'&&e.data.action==='stop'){window.removeEventListener('message',tick);window.stopReceived=true}
  }));
  await close();await page.waitForFunction(()=>window.stopReceived);
  await page.evaluate(()=>{window.delayLock=false;window.deliver()});
  await released();
  await open();await state('active');
  await page.evaluate(()=>document.querySelector('iframe').remove());
  await released();assert.deepEqual(errors,[]);
  console.log('PASS Screen wake lock, toggle, visibility, denial, retry, late resolution and frame removal');
 }catch(e){
  console.error('Wake test state',errors,await page.evaluate(()=>({calls:window.calls,locks:window.locks?.map(l=>l.released),host:window.hydropipEmbedHost,hidden:document.hidden,frame:document.querySelector('iframe')?.getBoundingClientRect().width})));
  for(const f of page.frames().slice(1))console.error(await f.evaluate(()=>({ref:document.referrer,hidden:document.hidden,button:document.querySelector('.gm-awake')?.outerHTML})));
  throw e;
 }finally{await ctx.close();}
}
