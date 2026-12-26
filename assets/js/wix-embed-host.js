(function(){
  'use strict';
  if(window.hydropipEmbedHost)return;
  window.hydropipEmbedHost=true;
  var origin='https://hydropip-pip-api.onrender.com';
  var pending=false;
  var heights=new WeakMap();
  function set(node,key,value){if(node&&node.style.getPropertyValue(key)!==value)node.style.setProperty(key,value,'important')}
  function kind(frame){try{var url=new URL(frame.src);if(url.origin!==origin)return null;if(url.pathname==='/home.html'&&location.pathname==='/')return 'home';if(url.pathname==='/pip.html'&&/^\/pip\/?$/.test(location.pathname))return 'pip'}catch(error){}return null}
  // Wix can finish loading the notebook before its iframe permissions apply.
  // Keep one display lock for the currently visible Pip frame only.
  var gardenWake=null;
  function wakeStatus(owner,status){
    owner.source.postMessage({type:'HYDROPIP_GARDEN_WAKE_STATUS',id:owner.id,status:status},origin);
  }
  function endWake(){
    var owner=gardenWake;
    if(!owner)return;
    gardenWake=null;
    clearTimeout(owner.timeout);
    if(owner.lock)owner.lock.release().catch(function(){});
  }
  function validGarden(owner){
    return !document.hidden&&owner.frame.isConnected&&kind(owner.frame)==='pip'&&
      owner.frame.src===owner.url&&owner.source===owner.frame.contentWindow&&owner.frame.getClientRects().length>0;
  }
  function renewWake(owner){
    clearTimeout(owner.timeout);
    // A crashed or replaced frame cannot keep the screen on indefinitely.
    owner.timeout=setTimeout(function(){if(gardenWake===owner)endWake()},45000);
  }
  window.addEventListener('message',async function(event){
    var data=event.data;
    if(event.origin!==origin||!data||data.type!=='HYDROPIP_GARDEN_WAKE'||
       typeof data.id!=='string'||!/^[-a-zA-Z0-9]{8,80}$/.test(data.id))return;
    var owner=gardenWake;
    if(data.action==='stop'||data.action==='renew'){
      if(!owner||owner.source!==event.source||owner.id!==data.id)return;
      if(data.action==='stop'||!validGarden(owner))endWake();
      else {renewWake(owner);if(owner.lock&&!owner.lock.released)wakeStatus(owner,'active')}
      return;
    }
    if(data.action!=='start')return;
    var frame=Array.from(document.querySelectorAll('iframe')).find(function(f){
      return f.contentWindow===event.source&&kind(f)==='pip';
    });
    if(!frame)return;
    owner={frame:frame,url:frame.src,source:event.source,id:data.id};
    if(!validGarden(owner))return;
    endWake();
    if(!navigator.wakeLock){wakeStatus(owner,'unsupported');return}
    gardenWake=owner;renewWake(owner);
    try{
      var lock=await navigator.wakeLock.request('screen');
      if(gardenWake!==owner||!validGarden(owner)||lock.released){
        if(gardenWake===owner){endWake();wakeStatus(owner,'paused')}
        await lock.release();return;
      }
      owner.lock=lock;
      lock.addEventListener('release',function(){
        if(gardenWake===owner){owner.lock=null;endWake();wakeStatus(owner,'paused')}
      },{once:true});
      wakeStatus(owner,'active');
    }catch(error){if(gardenWake===owner){endWake();wakeStatus(owner,'paused')}}
  });
  document.addEventListener('visibilitychange',function(){if(document.hidden)endWake()});
  window.addEventListener('pagehide',endWake);
  function fit(frame,type){
    if(type==='pip'){
      var permissions=(frame.getAttribute('allow')||'').split(';').map(function(value){return value.trim()}).filter(function(value){return value&&!/^microphone(?:\s|$)/i.test(value)});
      permissions=permissions.filter(function(value){return !/^screen-wake-lock(?:\s|$)/i.test(value)});
      permissions.push('microphone '+origin,'screen-wake-lock '+origin);
      var allow=permissions.join('; ');if(frame.getAttribute('allow')!==allow){
        frame.setAttribute('allow',allow);
        // Inherited permissions are fixed when the child document navigates.
        // Apply the new policy once when this Pip iframe is first discovered.
        if(!frame.dataset.pipMicrophoneReady){frame.dataset.pipMicrophoneReady='true';frame.src=frame.src;}
      }
    }
    var component=frame.closest('[id^="comp-"]');if(!component)return;
    set(component,'width','100%');set(component,'max-width','none');set(component,'min-width','0px');set(component,'margin-left','0px');set(component,'margin-right','0px');set(component,'justify-self','stretch');
    set(frame,'width','100%');set(frame,'display','block');
    var section=component.closest('section');
    if(section){
      set(section,'min-height','0px');set(section,'height','auto');set(section,'grid-template-rows','auto');
      var container=component.parentElement;
      set(container,'min-height','0px');set(container,'height','auto');set(container,'grid-template-rows','auto');
    }
    if(type==='home'){
      var height=heights.get(frame);
      if(height){set(component,'height',height+'px');set(component,'min-height','0px');set(frame,'height',height+'px');set(frame,'min-height','0px')}
    }else{
      var top=Math.max(0,frame.getBoundingClientRect().top);
      var height=Math.max(180,Math.round((window.visualViewport?window.visualViewport.height:innerHeight)-top));
      set(component,'height',height+'px');set(component,'min-height','0px');set(frame,'height',height+'px');set(frame,'min-height','0px');
      // These are the published outer Wix footer containers, never the app's footer.
      ['#comp-msamze6g','#comp-msamze6g_r_comp-kbgakgyt'].forEach(function(selector){var footer=document.querySelector(selector);set(footer,'display','none');set(footer,'height','0px');set(footer,'min-height','0px')});
    }
  }
  function apply(){pending=false;if(gardenWake&&!validGarden(gardenWake))endWake();document.querySelectorAll('iframe').forEach(function(frame){var type=kind(frame);if(type)fit(frame,type)})}
  function schedule(){if(!pending){pending=true;requestAnimationFrame(apply)}}
  window.addEventListener('message',function(event){
    if(event.origin!==origin||!event.data||event.data.type!=='HYDROPIP_EMBED_HEIGHT')return;
    var height=Number(event.data.height);if(!Number.isFinite(height)||height<100||height>30000)return;
    document.querySelectorAll('iframe').forEach(function(frame){if(frame.contentWindow===event.source&&kind(frame)==='home'){heights.set(frame,Math.ceil(height));schedule()}});
  });
  window.addEventListener('resize',schedule,{passive:true});
  if(window.visualViewport)window.visualViewport.addEventListener('resize',schedule,{passive:true});
  function observe(){new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true});schedule()}
  if(document.documentElement)observe();else document.addEventListener('DOMContentLoaded',observe,{once:true});
  [0,100,500,1500].forEach(function(delay){setTimeout(schedule,delay)});
})();
