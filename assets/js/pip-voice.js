// Voice transport is separate from notebook operations so camera can be added later.
export function initPipVoice({ request, context, consult, refresh }) {
  const panel = document.createElement('aside'); panel.className = 'pip-voice'; panel.hidden = true;
  panel.setAttribute('aria-label', 'Talk to Pip');
  panel.innerHTML = '<button type="button" data-voice-start>Talk to Pip</button><section hidden data-voice-session><strong data-voice-state role="status">Ready</strong><p data-voice-garden></p><div data-voice-transcript role="log" aria-label="Voice conversation"></div><div data-voice-review></div><button type="button" data-voice-mute>Pause microphone</button><button type="button" data-voice-stop>End conversation</button><audio autoplay controls hidden></audio></section><small>Voice preview · AI-generated voice. Audio is sent to OpenAI while connected. Keep this page open.</small><p data-voice-error role="alert"></p>';
  document.body.append(panel);
  const el = name => panel.querySelector('[data-voice-' + name + ']');
  const audio = panel.querySelector('audio');
  let pc, dc, stream, scope, generation = 0, timer, watcher, review, busy = false, history = [], lastWords = '', heardReview = false, reviewResponse = false, speaking = false, speechTurn = 0, transcriptTurn = 0, reviewedTurn = 0;
  const calls = new Set();
  let wakeLock=null,wakePending=-1,backgroundTimer=null,connectionTimer=null,manuallyMuted=false;
  const awake=document.createElement('small');el('state').after(awake);
  async function keepAwake(){
    const epoch=generation;if(!scope||document.hidden||wakeLock||wakePending===epoch)return;wakePending=epoch;
    try{const lock=await navigator.wakeLock?.request('screen');if(!lock){awake.textContent='Keep the screen unlocked while talking.';return;}if(epoch!==generation||!scope||document.hidden){await lock.release();return;}wakeLock=lock;awake.textContent='Screen stays awake while talking.';lock.addEventListener('release',()=>{if(wakeLock===lock)wakeLock=null;});}
    catch{if(epoch===generation)awake.textContent='Screen-awake permission unavailable. Keep the phone unlocked.';}
    finally{if(wakePending===epoch)wakePending=-1;}
  }
  const same = () => scope && ['memberId', 'projectId', 'conversationId'].every(k => scope[k] === context()[k]);
  const state = text => { el('state').textContent = text;document.dispatchEvent(new CustomEvent('hydropip:voice-state',{detail:{active:Boolean(scope),label:text}})); };
  function line(who, text) { const p = document.createElement('p'); p.textContent = who + ': ' + text; el('transcript').append(p); p.scrollIntoView({ block: 'nearest' }); }
  function send(event) { if (dc?.readyState === 'open') dc.send(JSON.stringify(event)); }
  function stop(message = '') {
    generation++; clearTimeout(timer); clearInterval(watcher); dc?.close(); pc?.close(); stream?.getTracks().forEach(t => t.stop());
    clearTimeout(backgroundTimer);clearTimeout(connectionTimer);void wakeLock?.release();wakeLock=null;awake.textContent='';
    dc = pc = stream = null; scope = null; review = null; busy = false; heardReview = false; reviewResponse = false; calls.clear();
    speaking = false; audio.srcObject = null; el('session').hidden = true; el('start').hidden = false; el('start').disabled = false;
    el('error').textContent = message;
    document.dispatchEvent(new CustomEvent('hydropip:voice-state',{detail:{active:false,label:message||'Microphone off'}}));
  }
  function renderReview() {
    el('review').textContent = review ? 'Proposed changes in ' + review.grow + ': ' + review.rows.map(r => r.label + '. Before: ' + r.before + '. After: ' + r.after).join('. ') + '. Nothing is saved yet.' : '';
  }
  async function tool(item, started) {
    if (calls.has(item.call_id)) return; calls.add(item.call_id);
    let output;
    try {
      if (!same() || started !== generation) return;
      if (busy) throw Error('Please wait for the current garden lookup to finish.');
      busy = true; state('Checking your notebook…');
      const args = JSON.parse(item.arguments || '{}');
      if (item.name === 'prepare_tower_level'||item.name==='prepare_tower_reset') {
        review=null;heardReview=false;lastWords='';renderReview();
        const data=await request('/api/pip/projects/'+encodeURIComponent(scope.projectId)+'/tower-plan/'+(item.name==='prepare_tower_reset'?'reset-review':'field-review'),{method:'POST',body:JSON.stringify({...args,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone})});
        if(!same()||started!==generation)return;
        review={...data.review,operationId:crypto.randomUUID()};renderReview();document.dispatchEvent(new CustomEvent('hydropip:field-review',{detail:review}));
        output={saved:false,review:review.readback,instruction:'Read the readback verbatim. Ask for save those changes after the full readback.'};
      } else if (item.name === 'consult_garden') {
        if(/\b(clear(?:ing)?|reset(?:ting)?|replant(?:ing)?)\b[\s\S]*\btowers?\b|\btowers?\b[\s\S]*\b(clear(?:ing)?|reset(?:ting)?|replant(?:ing)?)\b/i.test(lastWords||args.question||'')&&!/\b(why|how|should|advice|recommend)\b/i.test(lastWords||''))throw Error('This is a tower recording command. Use prepare_tower_reset and preserve its exceptions; ask only for missing pot letters or variety. Do not give unrelated advice.');
        review = null; heardReview = false; lastWords = ''; renderReview();
        if (typeof args.question !== 'string' || !args.question.trim() || args.question.length > 6000) throw Error('Please ask a shorter question.');
        const data = await consult(args.question, history, { ...scope });
        if (!same() || started !== generation) return;
        history.push({ role: 'user', content: args.question }, { role: 'assistant', content: data.answer }); history = history.slice(-16);
        const actions = data.actions || [];
        if (actions.length === 1 && ['calendar_change', 'create_reminders', 'planting'].includes(actions[0].type)) {
          const result = await request('/api/pip/projects/' + encodeURIComponent(scope.projectId) + '/action-reviews', { method: 'POST', body: JSON.stringify({ action: { ...actions[0], proposalId: crypto.randomUUID() }, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }) });
          if (!same() || started !== generation) return;
          review = result.review; renderReview();
        }
        output = { answer: data.answer, review: review ? el('review').textContent : null, saved: false, notice: actions.length && !review ? 'These changes need review in the notebook; voice cannot save this kind of change yet.' : undefined };
      } else if (item.name === 'confirm_changes') {
        if (!review || !heardReview || transcriptTurn <= reviewedTurn || !/^save those changes[.!?]*$/i.test(lastWords.trim())) throw Error('Nothing saved. First hear the complete review, then say exactly: save those changes.');
        const current = review; heardReview = false; lastWords = '';
        const data = current.kind==='tower'||current.kind==='tower_reset'
          ? await request('/api/pip/projects/'+encodeURIComponent(scope.projectId)+'/tower-plan/'+(current.kind==='tower_reset'?'reset-plant':'field-plant'),{method:'POST',body:JSON.stringify({...current.input,operationId:current.operationId,confirm:true,conditionsConfirmed:true,resetConfirmed:current.kind==='tower_reset'})})
          : await request('/api/pip/projects/' + encodeURIComponent(scope.projectId) + '/action-reviews/' + encodeURIComponent(current.id) + '/apply', { method: 'POST', body: JSON.stringify({ confirm: true, reviewRevision: current.revision }) });
        if (!same() || started !== generation) return;
        review = null; renderReview(); output = { saved: ['tower','tower_reset'].includes(current.kind)?Boolean(data.plan?.receipts?.[current.operationId]):Boolean(data.review.appliedAt), garden: current.grow };
        if(['tower','tower_reset'].includes(current.kind)&&output.saved)document.dispatchEvent(new CustomEvent('hydropip:field-saved',{detail:{review:current,result:data}}));
        try { await refresh(scope.projectId); } catch { output.notice = 'Saved. Reopen the notebook to refresh its display.'; }
      } else throw Error('That voice action is unavailable.');
    } catch (error) {
      output = { saved: false, error: error.message };
      // A failed or stale apply requires a new review, never an automatic retry.
      if (item.name === 'confirm_changes') { review = null; renderReview(); }
    } finally { if (started === generation) busy = false; }
    if (started !== generation || !same()) return;
    send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: item.call_id, output: JSON.stringify(output) } });
    reviewResponse = Boolean(output.review);
    send({ type: 'response.create' });
  }
  function event(data, started) {
    if (started !== generation || !same()) return;
    if(document.hidden){heardReview=false;reviewResponse=false;if(data.type==='response.done')for(const item of data.response?.output||[])if(item.type==='function_call')send({type:'conversation.item.create',item:{type:'function_call_output',call_id:item.call_id,output:JSON.stringify({saved:false,error:'The page is hidden and voice is paused. Repeat the request after returning.'})}});return;}
    if (data.type === 'input_audio_buffer.speech_started') { speechTurn++; state('Listening…'); lastWords = ''; if (speaking) { heardReview = false; reviewResponse = false; } }
    if (data.type === 'conversation.item.input_audio_transcription.completed') { transcriptTurn = speechTurn; lastWords = data.transcript || ''; line('You', lastWords); }
    if (data.type === 'response.output_audio_transcript.done') {
      line('Pip', data.transcript || '');
      // Authorize only if every actual proposed value appears in the spoken text.
      const normalize = s => String(s).toLowerCase().replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten)\b/g,w=>['zero','one','two','three','four','five','six','seven','eight','nine','ten'].indexOf(w)).replace(/[^a-z0-9]/g, '');
      const spoken = normalize(data.transcript);
      reviewResponse = Boolean(review && (['tower','tower_reset'].includes(review.kind)?spoken.includes(normalize(review.readback)):spoken.includes(normalize(review.grow)) && review.rows.every(r => spoken.includes(normalize(r.label)) && spoken.includes(normalize(r.before)) && spoken.includes(normalize(r.after)))));
    }
    if (data.type === 'output_audio_buffer.stopped') { speaking = false; heardReview = reviewResponse; reviewedTurn = speechTurn; lastWords = ''; state('Listening…'); }
    if (data.type === 'output_audio_buffer.cleared') { speaking = false; heardReview = false; reviewResponse = false; }
    if (data.type === 'output_audio_buffer.started') { speaking = true; state('Pip is speaking…'); }
    if (data.type === 'response.done') for (const item of data.response?.output || []) if (item.type === 'function_call') void tool(item, started);
    if (data.type === 'error'&&data.error?.code!=='response_cancel_not_active') stop('The voice connection had a problem. Your microphone is off. You can restart or type your question.');
  }
  async function start() {
    stop(); const started = generation; scope = { ...context() }; history = []; lastWords = ''; el('transcript').textContent = ''; el('review').textContent = '';
    if (!scope.memberId || !scope.projectId) return stop('Open a garden notebook before starting voice.');
    el('start').disabled = true; el('session').hidden = false; el('garden').textContent = scope.title; state('Connecting…');
    watcher = setInterval(() => { if (!same()) stop('Voice ended because the selected garden or account changed.'); }, 250);
    timer = setTimeout(() => stop('The voice connection timed out. Please try again.'), 30000);
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) throw Error('Voice needs a supported browser with microphone access. Open HydroPip directly if the embedded page blocks it.');
      const media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
      if (started !== generation || !same()) { media.getTracks().forEach(t => t.stop()); return; }
      stream = media;manuallyMuted=false;void keepAwake();pc = new RTCPeerConnection(); stream.getTracks().forEach(t => pc.addTrack(t, stream));
      pc.ontrack = e => { audio.srcObject = e.streams[0]; audio.play().catch(() => { audio.hidden = false; state('Tap Play to hear Pip'); }); };
      pc.onconnectionstatechange = () => {if(!pc)return;if(pc.connectionState==='connected')clearTimeout(connectionTimer);else if(pc.connectionState==='disconnected'){state('Connection interrupted. Trying to reconnect…');clearTimeout(connectionTimer);connectionTimer=setTimeout(()=>stop('The connection did not recover. Your transcript remains on screen.'),15000);}else if(['failed','closed'].includes(pc.connectionState))stop('Voice disconnected. Your transcript remains on screen.');};
      dc = pc.createDataChannel('oai-events'); dc.onmessage = e => { try { event(JSON.parse(e.data), started); } catch { stop('Voice stopped after an unexpected response.'); } };
      dc.onopen = () => { state('Listening…'); send({ type: 'response.create', response: { instructions: 'Introduce yourself as Pip in one short sentence. Ask what the gardener wants to work on. Do not claim to have checked any records.' } }); };
      dc.onclose = () => { if (started === generation) stop('Voice ended. Your microphone is off.'); };
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
      const result = await request('/api/pip/voice/session', { method: 'POST', body: JSON.stringify({ sdp: offer.sdp, projectId: scope.projectId,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone }) });
      if (started !== generation || !same()) return;
      await pc.setRemoteDescription({ type: 'answer', sdp: result.sdp });
      el('start').hidden = true; el('mute').textContent = 'Pause microphone';
      clearTimeout(timer); timer = setTimeout(() => stop('This twenty-minute conversation ended. Your transcript remains on screen.'), Math.min(result.previewSeconds || 1200, 1200) * 1000);
    } catch (error) { if (started === generation) stop(error.name === 'NotAllowedError' ? 'Microphone access was blocked. Allow it in your browser, or continue typing.' : error.message); }
  }
  el('start').onclick = start; el('stop').onclick = () => stop('Conversation ended. Your microphone is off.');
  document.addEventListener('hydropip:voice-start',()=>{if(!panel.hidden&&!scope)void start();});
  document.addEventListener('hydropip:voice-stop',()=>stop('Conversation ended. Your microphone is off.'));
  el('mute').onclick = () => { manuallyMuted=!manuallyMuted;const tracks = stream?.getAudioTracks() || [];tracks.forEach(t => { t.enabled = !manuallyMuted; }); el('mute').textContent = manuallyMuted ? 'Resume microphone' : 'Pause microphone'; state(manuallyMuted ? 'Microphone paused' : 'Listening…'); heardReview = false; };
  document.addEventListener('visibilitychange', () => {if(!scope)return;clearTimeout(backgroundTimer);if(document.hidden){stream?.getAudioTracks().forEach(t=>t.enabled=false);audio.muted=true;heardReview=false;reviewResponse=false;send({type:'response.cancel'});void wakeLock?.release();wakeLock=null;state('Microphone paused. Return to this page to continue.');backgroundTimer=setTimeout(()=>stop('Voice ended after two minutes away. Your transcript remains on screen.'),120000);}else{stream?.getAudioTracks().forEach(t=>t.enabled=!manuallyMuted);audio.muted=false;void keepAwake();state(manuallyMuted?'Microphone paused':'Listening…');}});
  window.addEventListener('pagehide', () => stop());
  async function update() { const owner = context().memberId; if (!owner) { panel.hidden = true; stop(); return; } try { const result = await request('/api/pip/voice/status'); if (owner === context().memberId) panel.hidden = !result.enabled; } catch { panel.hidden = true; } window.HydroPipVoiceAvailable=!panel.hidden;document.dispatchEvent(new CustomEvent('hydropip:voice-availability',{detail:!panel.hidden})); }
  return { update, stop };
}
