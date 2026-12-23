import assert from "node:assert/strict";
import { inspectHealth } from "./check-ai-health.js";
import { activeModel, chatModel, feedbackModel } from "./pipModels.js";
import { getPipUsageConfig } from "./pipUsage.js";
import { checkAnswer, createMonitor } from "./pipMonitor.js";
import { readRetirements, withWarnings } from "./modelRetirements.js";

process.env.PIP_MODEL = "gpt-5-mini";
process.env.PIP_FEEDBACK_MODEL = "gpt-5-mini-2025-08-07";
process.env.PIP_MODEL_INPUT_COST_PER_MILLION = "0.25";
process.env.PIP_MODEL_OUTPUT_COST_PER_MILLION = "2.00";
assert.equal(chatModel(), "gpt-6-luna");
assert.equal(feedbackModel(), chatModel());
assert.equal(activeModel("operator-selected-model"), "operator-selected-model");
assert.equal(getPipUsageConfig().outputCostPerMillion, 0.5);
assert.equal(getPipUsageConfig().inputCostPerMillion, 0.1);
const document = [
  "| Shutdown date | Affected model | Status | Recommended replacement | Notice date |",
  "| -- | -- | -- | -- | -- |",
  "| **Mar 31, 2027** | <a id='x'></a>\x60gpt-6-luna\x60, \x60test-snapshot\x60 | Deprecated | \x60future-model\x60 | Sep 30, 2026 |",
  "| **Feb 1, 2027** | \x60gpt-6-luna-other\x60 | Deprecated | \x60gpt-6-luna\x60 | Oct 1, 2026 |"
].join("\n");
const dates = readRetirements(document, [chatModel(), "future-model"]);
assert.deepEqual(dates, [{model:"gpt-6-luna", shutdown:"2027-03-31"}]);
assert.throws(() => readRetirements("<html>not a calendar</html>", []));
const end = Date.parse("2027-03-31");
for (const [days, expected] of [[91,null],[90,"90-day"],[61,"90-day"],[60,"60-day"],[31,"60-day"],[30,"30-day"],[1,"30-day"],[0,"retired"],[-1,"retired"]]) {
  assert.equal(withWarnings(dates, end - days * 86400000)[0].warning, expected);
}
const good = {mode:"ai_rag",answer:"Tower #3 is 50% below normal. Check the feed.",aiUsage:{model:chatModel(),inputTokens:100,outputTokens:42}};
assert.equal(checkAnswer(good), null);
assert.equal(checkAnswer({...good, mode:"ai_tools_rag"}), null);
assert.equal(checkAnswer({...good, mode:"context_fallback"}), "fallback");
assert.equal(checkAnswer({...good, aiUsage:{}}), "missing_usage");
assert.equal(checkAnswer({...good, answer:"Tower 2 is fine."}), "wrong_answer");
let now = end - 60 * 86400000, calls = 0, enabled = true, reply = good, feedback = true, failFeed = false;
const monitor = createMonitor({
  now: () => now, enabled: () => enabled, feedbackEnabled: () => true, log: () => {},
  generate: async () => { calls++; return reply; },
  analyze: async () => ({analyzedBy:feedback?"ai":"rules", model:chatModel(), summary:"synthetic"}),
  calendar: async () => {if(failFeed) throw Error("private diagnostic"); return dates;}
});
assert.equal(monitor.snapshot().status, "checking");
await Promise.all([monitor.run(), monitor.run(), monitor.run()]);
assert.equal(monitor.snapshot().status, "healthy");
assert.equal(monitor.snapshot().calendar.retirements[0].warning, "60-day");
const live = {ok:true, ...monitor.snapshot()};
assert.deepEqual(inspectHealth(live, now).problems, []);
assert.equal(inspectHealth(live, now).deadlines[0].warning, "60-day");
assert.ok(inspectHealth(live, now + 23 * 60000).problems.length);
assert.ok(inspectHealth({...live,chat:{...live.chat,outputTokens:0}}, now).problems.length);
assert.ok(inspectHealth({ok:true, ai:true}, now).problems.length);
assert.ok(inspectHealth({...live,feedback:{status:"disabled"}},now).problems.length);
assert.ok(inspectHealth({...live,calendar:{...live.calendar,retirements:withWarnings(dates,end)}},now).problems.length);
for(let i=0;i<100;i++) monitor.snapshot();
await monitor.run();
assert.equal(calls, 1);
monitor.recordFailure("chat","ai_error_fallback");
assert.equal(monitor.snapshot().status,"degraded");
now += 120000;
reply = {mode:"ai_error_fallback",answer:"Tower 3 is 50% below normal"};
await monitor.run();
assert.equal(monitor.snapshot().status,"degraded");
assert.equal(monitor.snapshot().chat.issue, "fallback");
now += 300000; reply=good;
await monitor.run();
assert.equal(monitor.snapshot().status,"healthy");
assert.ok(monitor.snapshot().chat.lastFailure);
now += 24*60000;
assert.equal(monitor.snapshot().status,"stale");
now += 86400000; feedback=false; failFeed=true;
await monitor.run();
assert.equal(monitor.snapshot().chat.status,"healthy");
assert.equal(monitor.snapshot().feedback.status,"degraded");
assert.equal(monitor.snapshot().calendar.status,"degraded");
assert.equal(monitor.snapshot().calendar.retirements[0].warning,"60-day");
assert.doesNotMatch(JSON.stringify(monitor.snapshot()),/private diagnostic|synthetic|Tower/);
enabled=false;
assert.equal(monitor.snapshot().status,"disabled");
console.log("PASS model migration, pricing, exact calendar matching, 90/60/30 boundaries, fallback detection, stale data, outage, recovery, isolation and disabled mode");
