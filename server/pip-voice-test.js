import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pip-voice-'));
Object.assign(process.env, { NODE_ENV: 'test', DATABASE_URL: '', OPENAI_API_KEY: '', PIP_AI_DISABLED: 'true', PIP_VOICE_PREVIEW: 'true', PIP_VOICE_PREVIEW_MEMBERS: 'voice-owner', PIP_MEMORY_FILE: path.join(out, 'memory.json'), PIP_BRIDGE_SECRET: 'fictional-voice-test-secret', DOTENV_CONFIG_PATH: path.join(out, 'absent.env'), PIP_ALLOWED_ORIGINS: 'http://127.0.0.1:4288' });
const { app } = await import('./index.js');
const { issuePipSession } = await import('./pipAuth.js');
const memory = await import('./pipMemory.js'); memory.resetMemoryForTests();
const member = { id: 'voice-owner' }, subscription = { active: true }, token = issuePipSession({ member, subscription });
const outsider = issuePipSession({ member: { id: 'other' }, subscription });
const project = (await memory.createProject({ user: member, subscription, type: 'existing_system_setup', title: 'Test garden' })).project;
const realFetch = globalThis.fetch; let upstream = 0, session;
globalThis.fetch = async (url, options) => {
  if (String(url) === 'https://api.openai.com/v1/realtime/calls') {
    upstream++; session = JSON.parse(options.body.get('session'));
    assert.equal(options.headers.Authorization, 'Bearer fictional-key');
    return new Response('v=0\r\nmock-answer', { status: 201 });
  }
  return realFetch(url, options);
};
app.get('/voice-fixture', (_req, res) => res.type('html').send('<!doctype html><html><body><h1>Voice test</h1><script type="module">import {initPipVoice} from "/assets/js/pip-voice.js"; window.setupVoice=initPipVoice;</script></body></html>'));
const server = await new Promise(resolve => { const s = app.listen(4288, '127.0.0.1', () => resolve(s)); });
const base = 'http://127.0.0.1:4288'; let browser;
async function api(route, body, auth = token) { return realFetch(base + '/api/pip/voice/' + route, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth }, body: body ? JSON.stringify(body) : undefined }); }
const results = [];
async function check(name, fn) { await fn(); results.push(name); console.log('PASS ' + name); }
try {
  await check('Voice requires a signed session and an explicit trusted preview account', async () => {
    assert.equal((await api('session', { sdp: 'v=0', projectId: project.id }, '')).status, 401);
    assert.equal((await api('session', { sdp: 'v=0', projectId: project.id }, outsider)).status, 403);
    assert.equal(upstream, 0);
  });
  await check('No upstream call when AI is disabled', async () => { assert.equal((await api('session', { sdp: 'v=0', projectId: project.id })).status, 503); assert.equal(upstream, 0); });
  process.env.OPENAI_API_KEY = 'fictional-key'; process.env.PIP_AI_DISABLED = 'false';
  await check('Malformed offers and other gardens cannot create sessions', async () => { assert.equal((await api('session', { sdp: 'x', projectId: project.id })).status, 400); assert.equal((await api('session', { sdp: 'v=0', projectId: 'not-owned' })).status, 404); assert.equal(upstream, 0); });
  await check('Session proxy uses server credentials and grounded tools; returns only SDP', async () => {
    const r = await api('session', { sdp: 'v=0', projectId: project.id }); assert.equal(r.status, 200); const data = await r.json(); assert.deepEqual(Object.keys(data).sort(), ['previewSeconds', 'sdp']);
    assert.equal(session.model, 'gpt-realtime-2.1-mini'); assert.equal(session.audio.input.transcription.model, 'gpt-transcribe'); assert.deepEqual(session.tools.map(t => t.name), ['prepare_tower_reset','prepare_tower_level', 'consult_garden', 'confirm_changes']); assert.match(session.instructions, /Test garden/);assert.doesNotMatch(session.instructions,/EVERY gardening/);assert.match(session.instructions,/Do not give feeding/); assert.match(r.headers.get('cache-control'), /no-store/);assert.equal(data.previewSeconds,1200);
  });
  await check('Voice startup is rate limited before reaching OpenAI', async () => { for (let i = 0; i < 2; i++) assert.equal((await api('session', { sdp: 'v=0', projectId: project.id })).status, 200); assert.equal((await api('session', { sdp: 'v=0', projectId: project.id })).status, 429); assert.equal(upstream, 3); });
  await check('Microphone policy is scoped to the preview app page', async () => { assert.match((await realFetch(base + '/pip.html')).headers.get('permissions-policy'), /microphone=\(self\)/); assert.match((await realFetch(base + '/home.html')).headers.get('permissions-policy'), /microphone=\(\)/); });
  if (process.argv.includes('--ui')) {
    const require = createRequire(import.meta.url); const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
    browser = await chromium.launch({ headless: true }); const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    await check('Seed Vault and the field keep the paused voice preview out of the way', async () => {
      await page.goto(base + '/pip.html?pro=1&projectId=' + project.id);
      await page.evaluate(data => window.postMessage({ type: 'HYDROPIP_PIP_SESSION', sessionToken: data.token, member: data.member, subscription: data.subscription }, location.origin), { token, member, subscription });
      await page.waitForSelector('body.pro-active');
      await page.locator('[data-pro-page="seeds"]').click();
      await page.waitForSelector('[data-pro-panel="seeds"].active');
      assert.equal(await page.locator('.pip-voice').count(),0);
      assert.equal(await page.locator('[data-field-talk]:visible').count(),0);
      assert.equal(await page.evaluate(()=>Boolean(window.HydroPipVoiceAvailable)),false);
    });
    await page.goto(base + '/voice-fixture'); await page.waitForFunction(() => window.setupVoice);
    await page.evaluate(async () => {
      window.ctx = { memberId: 'voice-owner', projectId: 'garden-a', conversationId: 'chat-a', title: 'Test garden' }; window.writes = []; window.stoppedTracks = 0;
      window.wakeRequests=0;window.wakeReleases=0;Object.defineProperty(navigator,'wakeLock',{configurable:true,value:{request:async()=>{window.wakeRequests++;return{release:async()=>{window.wakeReleases++;},addEventListener(){}};}}});
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async constraints => { if (constraints.video !== false) throw Error('Camera was requested');window.microphone={enabled:true,stop:()=>window.stoppedTracks++}; return { getTracks: () => [window.microphone], getAudioTracks: () => [window.microphone] }; } });
      window.RTCPeerConnection = class { constructor() { window.peer = this; this.connectionState = 'connected'; } addTrack() {} createDataChannel() { const channel = { readyState: 'open', send: msg => window.writes.push(JSON.parse(msg)), close() {} }; window.channel = channel; return channel; } async createOffer() { return { sdp: 'v=0' }; } async setLocalDescription() {} async setRemoteDescription() { window.channel.onopen(); } close() {} };
      window.applies = 0;
      window.consultCalls=0;
      window.voice = window.setupVoice({ context: () => window.ctx, request: async (url, options) => {
        if (url.endsWith('/status')) return { enabled: true };
        if (url.endsWith('/session')) return { sdp: 'v=0', previewSeconds: 1200 };
        if (url.endsWith('/field-review')) return {review:{kind:'tower',projectId:'garden-a',grow:'Test garden',quantity:4,input:{tower:1,level:2},readback:'Test garden. Tower 1, level 2. Four pots of Basil.',rows:[{label:'Plant this level',before:'No plants recorded',after:'Test garden. Tower 1, level 2. Four pots of Basil.'}]}};
        if(url.endsWith('/reset-review'))return{review:{kind:'tower_reset',projectId:'garden-a',grow:'Test garden',quantity:158,shape:{towers:4,levels:10},input:{keep:{tower:4,level:8}},readback:'Test garden. Clear four towers. Keep two pepper plants in tower four level eight pots A and B. Record 158 lettuce seeds.',rows:[]}};
        if (url.endsWith('/field-plant')) {window.applies++;const input=JSON.parse(options.body);return {plan:{receipts:{[input.operationId]:{at:'now'}}}};}
        if(url.endsWith('/reset-plant')){const input=JSON.parse(options.body);if(input.resetConfirmed!==true)throw Error('Missing reset confirmation');window.applies++;return{plan:{receipts:{[input.operationId]:{at:'now'}}}};}
        if (url.endsWith('/apply')) { window.applies++; return { review: { appliedAt: 'now' } }; }
        return { review: { id: 'r', revision: 'rev', grow: 'Test garden', rows: [{ label: 'Add task', before: 'Not saved', after: 'Check pump tomorrow' }] } };
      }, consult: async () => {window.consultCalls++;return { answer: 'Review a pump check.', actions: [{ type: 'create_reminders', reminders: [] }] };}, refresh: async () => {} });
      await window.voice.update();
      window.emitVoice = event => window.channel.onmessage({ data: JSON.stringify(event) });
      window.callVoice = (name, id) => window.emitVoice({ type: 'response.done', response: { output: [{ type: 'function_call', call_id: id, name, arguments: JSON.stringify({ question: 'Remind me to check the pump tomorrow' }) }] } });
    });
    await check('Phone voice panel starts without camera access', async () => { await page.getByRole('button', { name: 'Talk to Pip', exact: true }).click(); await page.getByText('Listening…', { exact: true }).waitFor(); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); });
    await check('Screen awake is acquired; hiding pauses the mic and returning keeps the same conversation',async()=>{
      assert.equal(await page.evaluate(()=>window.wakeRequests),1);
      await page.evaluate(()=>{window.hiddenForTest=false;Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.hiddenForTest});window.originalChannel=window.channel;window.hiddenForTest=true;document.dispatchEvent(new Event('visibilitychange'));});
      assert.equal(await page.evaluate(()=>window.microphone.enabled),false);assert.equal(await page.evaluate(()=>window.stoppedTracks),0);
      await page.evaluate(()=>{window.hiddenForTest=false;document.dispatchEvent(new Event('visibilitychange'));});assert.equal(await page.evaluate(()=>window.channel===window.originalChannel&&window.microphone.enabled),true);assert.equal(await page.evaluate(()=>window.wakeRequests),2);
    });
    await check('A casual yes cannot apply changes', async () => {
      await page.evaluate(() => window.callVoice('consult_garden', 'c1')); await page.waitForFunction(() => window.writes.some(x => x.item?.call_id === 'c1'));
      await page.evaluate(() => { window.emitVoice({ type: 'conversation.item.input_audio_transcription.completed', transcript: 'yes' }); window.callVoice('confirm_changes', 'c2'); });
      await page.waitForFunction(() => window.writes.some(x => x.item?.call_id === 'c2')); assert.equal(await page.evaluate(() => window.applies), 0);
    });
    await check('Interrupting a spoken review prevents confirmation', async () => {
      await page.evaluate(() => window.callVoice('consult_garden', 'interrupt-proposal')); await page.waitForFunction(() => window.writes.some(x => x.item?.call_id === 'interrupt-proposal'));
      await page.evaluate(() => {
        window.emitVoice({ type: 'output_audio_buffer.started' });
        window.emitVoice({ type: 'response.output_audio_transcript.done', transcript: 'Test garden. Add task. Before: Not saved. After: Check pump tomorrow.' });
        window.emitVoice({ type: 'input_audio_buffer.speech_started' });
        window.emitVoice({ type: 'output_audio_buffer.cleared' });
        window.emitVoice({ type: 'conversation.item.input_audio_transcription.completed', transcript: 'Save those changes.' });
        window.callVoice('confirm_changes', 'interrupt-save');
      });
      await page.waitForFunction(() => window.writes.some(x => x.item?.call_id === 'interrupt-save')); assert.equal(await page.evaluate(() => window.applies), 0);
    });
    await check('Full readback plus explicit spoken save applies the reviewed revision once', async () => {
      await page.evaluate(() => window.callVoice('consult_garden', 'c3')); await page.waitForFunction(() => window.writes.some(x => x.item?.call_id === 'c3'));
      await page.evaluate(() => {
        window.emitVoice({ type: 'output_audio_buffer.started' });
        window.emitVoice({ type: 'response.output_audio_transcript.done', transcript: 'Test garden. Add task. Before: Not saved. After: Check pump tomorrow.' });
        window.emitVoice({ type: 'output_audio_buffer.stopped' });
        window.emitVoice({ type: 'input_audio_buffer.speech_started' });
        window.emitVoice({ type: 'conversation.item.input_audio_transcription.completed', transcript: 'Save those changes.' });
        window.callVoice('confirm_changes', 'c4'); window.callVoice('confirm_changes', 'c4');
      });
      await page.waitForFunction(() => window.writes.some(x => x.item?.call_id === 'c4')); assert.equal(await page.evaluate(() => window.applies), 1);
    });
    await check('Tower voice tool reviews and confirms through the atomic field endpoint',async()=>{
      await page.evaluate(()=>window.callVoice('prepare_tower_level','tower-prepare'));await page.waitForFunction(()=>window.writes.some(x=>x.item?.call_id==='tower-prepare'));assert.equal(await page.evaluate(()=>window.applies),1);
      await page.evaluate(()=>{window.emitVoice({type:'output_audio_buffer.started'});window.emitVoice({type:'response.output_audio_transcript.done',transcript:'Test garden. Tower one, level two. 4 pots of Basil.'});window.emitVoice({type:'output_audio_buffer.stopped'});window.emitVoice({type:'input_audio_buffer.speech_started'});window.emitVoice({type:'conversation.item.input_audio_transcription.completed',transcript:'Save those changes.'});window.callVoice('confirm_changes','tower-confirm');});
      await page.waitForFunction(()=>window.writes.some(x=>x.item?.call_id==='tower-confirm'));assert.equal(await page.evaluate(()=>window.applies),2);
    });
    await check('A reset command cannot be sent to general chat or produce an unrelated advice delegation',async()=>{const before=await page.evaluate(()=>window.consultCalls);await page.evaluate(()=>{window.emitVoice({type:'conversation.item.input_audio_transcription.completed',transcript:'Clear all towers, replant with lettuce seeds and keep two mature pepper plants on level eight tower four'});window.callVoice('consult_garden','bad-route');});await page.waitForFunction(()=>window.writes.some(x=>x.item?.call_id==='bad-route'));assert.equal(await page.evaluate(()=>window.consultCalls),before);});
    await check('Combined tower reset reads and confirms the dedicated reset review',async()=>{await page.evaluate(()=>window.callVoice('prepare_tower_reset','reset-prepare'));await page.waitForFunction(()=>window.writes.some(x=>x.item?.call_id==='reset-prepare'));assert.equal(await page.evaluate(()=>window.applies),2);await page.evaluate(()=>{window.emitVoice({type:'output_audio_buffer.started'});window.emitVoice({type:'response.output_audio_transcript.done',transcript:'Test garden. Clear four towers. Keep two pepper plants in tower four level eight pots A and B. Record 158 lettuce seeds.'});window.emitVoice({type:'output_audio_buffer.stopped'});window.emitVoice({type:'input_audio_buffer.speech_started'});window.emitVoice({type:'conversation.item.input_audio_transcription.completed',transcript:'Save those changes.'});window.callVoice('confirm_changes','reset-confirm');});await page.waitForFunction(()=>window.writes.some(x=>x.item?.call_id==='reset-confirm'));assert.equal(await page.evaluate(()=>window.applies),3);});
    await check('Switching gardens stops the mic and rejects late tool events', async () => { await page.evaluate(() => { window.ctx.projectId = 'garden-b'; }); await page.getByText('Voice ended because the selected garden or account changed.').waitFor(); assert.equal(await page.evaluate(() => window.stoppedTracks), 1); assert.equal(await page.evaluate(() => window.applies), 3);assert.ok(await page.evaluate(()=>window.wakeReleases)>=2); });
    await check('Denied microphone permission explains recovery', async () => { await page.evaluate(() => { Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => { throw new DOMException('denied', 'NotAllowedError'); } }); }); await page.getByRole('button', { name: 'Talk to Pip', exact: true }).click(); await page.getByText(/Microphone access was blocked/).waitFor(); });
  }
} finally {
  await browser?.close(); globalThis.fetch = realFetch; server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await memory.closeMemoryForTests();
  console.log(JSON.stringify({ results, count: results.length }));
}
