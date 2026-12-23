import assert from "node:assert/strict";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";

const out = fs.mkdtempSync(path.join(os.tmpdir(), "pip-monitor-"));
const requests = [];
let fail = false;
const provider = http.createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  requests.push(body);
  res.setHeader("Content-Type", "application/json");
  if (fail) {
    res.statusCode = 404;
    return res.end(JSON.stringify({error:{message:"Synthetic retired model",code:"model_not_found"}}));
  }
  const text = "Tower 3 delivers 50% less. Inspect the feed tube and diffuser first.";
  res.end(JSON.stringify({
    id:"resp_test", object:"response", status:"completed", model:"gpt-6-luna",
    output:[{type:"message",id:"msg_test",role:"assistant",status:"completed",content:[{type:"output_text",text,annotations:[]}]}],
    usage:{input_tokens:101,output_tokens:36,total_tokens:137}
  }));
});
await new Promise(resolve => provider.listen(0, "127.0.0.1", resolve));
let server;
try {
  Object.assign(process.env, {
    NODE_ENV:"test", DATABASE_URL:"", OPENAI_API_KEY:"synthetic-loopback-only",
    OPENAI_BASE_URL:"http://127.0.0.1:" + provider.address().port + "/v1",
    PIP_MODEL:"gpt-5-mini", PIP_AI_DISABLED:"false", PIP_REVIEW_WEBHOOK_URL:"",
    PIP_MEMORY_FILE:path.join(out, "memory.json"), PIP_APPROVED_TRAINING_FILE:path.join(out, "training.md"),
    DOTENV_CONFIG_PATH:path.join(out, "absent.env")
  });
  const {app} = await import("./index.js");
  const {testPipGeneration} = await import("./pipAgent.js");
  const {checkAnswer} = await import("./pipMonitor.js");
  const message = "My four HydroPip feed lines delivered 100, 100, 50 and 100 mL. Which tower is weak and what percentage is missing?";
  assert.equal(checkAnswer(await testPipGeneration(message)), null);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].model, "gpt-6-luna");
  assert.equal(requests[0].store, false);
  assert.equal(requests[0].tools, undefined);
  assert.ok(!fs.existsSync(process.env.PIP_MEMORY_FILE));
  server = await new Promise(resolve => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const base = "http://127.0.0.1:" + server.address().port + "/api/pip";
  const ask = async () => {
    const response = await fetch(base + "/chat", {method:"POST", headers:{
      "Content-Type":"application/json",Origin:"https://hydropip-pip-api.onrender.com"
    },body:JSON.stringify({message})});
    const result = await response.json();
    assert.equal(response.status, 200, result.error);
    return result;
  };
  fail = true;
  const guide = await ask();
  assert.equal(guide.mode, "ai_error_fallback");
  assert.match(guide.answer, /Guide mode/);
  assert.ok(!guide.aiUsage && !guide.usage?.creditsUsed);
  const status = await fetch(base + "/ai-health");
  assert.equal(status.status, 503);
  assert.equal((await status.json()).chat.issue, "ai_error_fallback");
  const basic = await (await fetch(base + "/health")).json();
  assert.ok(basic.ok && !basic.ai);
  assert.equal(requests.length, 2);
  fail = false;
  const answer = await ask();
  assert.equal(checkAnswer(answer), null);
  assert.equal(answer.usage.creditsUsed, 1);
  assert.equal(requests.length, 3);
  console.log("PASS isolated Responses SDK, retired-model 404, guide disclosure, zero credits on failure, AI health 503, service available and one credit after recovery");
} finally {
  server?.close();
  provider.close();
}
