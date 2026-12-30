import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
Object.assign(process.env, {NODE_ENV:'test', DATABASE_URL:'', OPENAI_API_KEY:'',
  PIP_AI_DISABLED:'true', PIP_MEMORY_FILE:join(tmpdir(),randomUUID()+'.json'),
  PIP_ADMIN_KEY:randomUUID(), PIP_ADMIN_IP_MODE:'observe',PIP_ADMIN_ALLOWED_IPS:'',
  DOTENV_CONFIG_PATH:join(tmpdir(),randomUUID())});
import {createServer} from 'node:http';
const server=createServer().listen(0,'127.0.0.1');
await once(server,'listening');
const host='http://127.0.0.1:'+server.address().port;
process.env.PIP_ALLOWED_ORIGINS=host;
const {app}=await import('./index.js');
server.on('request',app);
const api='/api/pip/admin/',session=api+'session/';
const call=(path,opts={})=>fetch(host+path,opts);
const json={'Content-Type':'application/json',Origin:host};
const post=(path,headers={},body='{}')=>call(path,{method:'POST',headers:{...json,...headers},body});
const key={Authorization:'Bearer '+process.env.PIP_ADMIN_KEY};
try{
  for(const route of ['/admin-control-center','/beta-admin.html','/pip-review-admin.html']){
    const page=await call(route);
    assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    assert.match(page.headers.get('cache-control'),/no-store/);
    const html=await page.text();
    assert.match(html,/Sign in with a passkey/);
    assert.doesNotMatch(html,/id="dashboard"|id="applications"/);
  }
  assert.equal((await call(api+'game-metrics')).status,401);
  assert.equal((await post(session+'key',key,'{"other":1}')).status,400);
  assert.equal((await post(session+'key',{...key,Origin:'https://www.hydropip.com'})).status,403);
  const invalid=await post(session+'key',{},'{');
  assert.equal(invalid.status,400);
  assert.deepEqual(Object.keys(await invalid.json()).sort(),['error','message']);
  const c=await post(session+'key',key);
  assert.equal(c.status,200);
  const cookie=c.headers.get('set-cookie');
  assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/i);
  const headers={Cookie:cookie.split(';')[0]};
  const view=await call('/admin-control-center',{headers});
  assert.match(await view.text(),/id="dashboard"/);
  assert.equal((await post(session+'logout',headers)).status,200);
  assert.equal((await call(api+'game-metrics',{headers})).status,401);
  const oversized=await post('/api/pip/game-events',{},JSON.stringify({name:'x'.repeat(260)}));
  assert.equal(oversized.status,413);
  const denied=await post('/api/pip/game-events',{},JSON.stringify({name:'game_open',extra:true}));
  assert.equal(denied.status,400);
  assert.equal((await call('/game/')).headers.get('content-security-policy').includes("script-src 'self';"),true);
  // Test the limiter in memory, without sending login attempts.
  const {budget}=await import('./gameSecurity.js');
  const guard=budget('fixture',2);let allowed=0,code=0;
  const response={set(){return this},status(n){code=n;return this},json(){}};
  for(let i=0;i<3;i++)guard({ip:'test'},response,()=>allowed++);
  assert.equal(allowed,2);assert.equal(code,429);
  process.env.NODE_ENV='production';
  process.env.RENDER='true';
  assert.equal((await call('/game/')).status,403);
  const https=await call('/game/',{headers:{'X-Forwarded-Proto':'https'}});
  assert.equal(https.status,200);assert.match(https.headers.get('strict-transport-security'),/max-age=/);
  console.log('Passed · standalone login shell, admin authorization, cookie revocation, origin, inputs, rate limits, HTTPS, game CSP.');
}finally{server.close()}
