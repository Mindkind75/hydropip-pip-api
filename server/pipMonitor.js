import { chatModel, feedbackModel } from "./pipModels.js";
import { pipAiDisabled, estimateModelCost } from "./pipUsage.js";
import { downloadRetirements, withWarnings } from "./modelRetirements.js";

const minute = 60_000, hour = 60 * minute;
const probeText = "In my four-tower HydroPip build I measured 100, 100, 50 and 100 mL at the feed ends in one minute. Which tower is weak, what percent below a normal tower is its flow, and what physical check comes first? Give the tower number and percentage as digits.";
const sampleFeedback = { category: "usability", page: "Synthetic check", message: "The estimate is hard to read on a narrow screen. Please wrap long part names." };
const iso = t => t == null ? null : new Date(t).toISOString();

export function checkAnswer(reply) {
  if (!["ai_rag", "ai_tools_rag"].includes(reply?.mode)) return "fallback";
  if (!(reply.aiUsage?.inputTokens > 0 && reply.aiUsage?.outputTokens > 0 && reply.aiUsage.model)) return "missing_usage";
  const text = String(reply.answer || "").replace(/[*_]/g, "");
  if (!/\b(?:tower\s*(?:#|no\.?)?\s*3\b|third tower|#?3\s+is\b)/i.test(text) ||
      !/\b50(?:\.0+)?\s*(?:%|percent)/i.test(text)) return "wrong_answer";
  return null;
}

async function bounded(fn, ms) {
  let timeout;
  try {
    return await Promise.race([fn(), new Promise((_, reject) => {
      timeout = setTimeout(() => reject(Error("timeout")), ms);
    })]);
  } finally { clearTimeout(timeout); }
}

// State lives per service process. Public reads never call a billable API.
// Failed checks remain visible until a new synthetic check succeeds.
export function createMonitor({
  generate, analyze, calendar = downloadRetirements, now = Date.now,
  enabled = () => !!process.env.OPENAI_API_KEY && !pipAiDisabled(),
  feedbackEnabled = () => process.env.PIP_FEEDBACK_AI_ENABLED !== "false",
  log = data => console.info("[pip-ai-monitor]", JSON.stringify(data))
}) {
  const chat = {}, feedback = {}, feed = {};
  let nextChat = 0, nextFeedback = 0, nextFeed = 0, running;
  function finish(state, problem, duration, info = {}) {
    const at = now();
    Object.assign(state, { at, problem, duration, ...info });
    if (problem) {
      state.lastFailure = at;
      state.failures = (state.failures || 0) + 1;
    } else {
      state.lastSuccess = at;
      state.failures = 0;
    }
  }
  function recordFailure(service, problem = "provider_error") {
    const state = service === "feedback" ? feedback : chat;
    finish(state, problem, null);
    // A burst of failed client requests must not create a burst of probes.
    if (state === chat) nextChat = Math.min(nextChat, now() + 2 * minute);
    else nextFeedback = Math.min(nextFeedback, now() + 5 * minute);
    if (state.failures === 1) log({ service, problem });
  }
  async function check(state, service, job, interval, retry) {
    const start = now(), lastFailure = state.lastFailure;
    let data;
    try { data = await bounded(job, 50_000); }
    catch (err) { data = { problem: err.message === "timeout" ? "timeout" : "check_failed" }; }
    // Do not let an older successful probe erase a more recent live failure.
    if (!data.problem && state.lastFailure !== lastFailure) return;
    finish(state, data.problem || null, now() - start, data);
    const next = now() + (state.problem ? retry : interval);
    if (state === chat) nextChat = next;
    if (state === feedback) nextFeedback = next;
    if (state === feed) nextFeed = next;
    log({ service, status: state.problem || "passed", at: iso(state.at), ms: state.duration });
  }
  async function tick() {
    const jobs = [];
    if (enabled() && now() >= nextChat) jobs.push(check(chat, "chat", async () => {
      const reply = await generate(probeText);
      return { problem: checkAnswer(reply), cost: estimateModelCost(reply.aiUsage || {}),
        model: reply.aiUsage?.model, tokens: reply.aiUsage?.outputTokens || 0 };
    }, 15 * minute, 5 * minute));
    if (enabled() && feedbackEnabled() && now() >= nextFeedback) jobs.push(check(feedback, "feedback", async () => {
      const result = await analyze(sampleFeedback);
      return { problem: result?.analyzedBy === "ai" && result.model && result.summary ? null : "fallback", model: result?.model };
    }, 6 * hour, 15 * minute));
    if (now() >= nextFeed) {
      await Promise.all(jobs);
      await check(feed, "calendar", async () => ({
        entries: await calendar([...new Set([chatModel(), feedbackModel(), chat.model, feedback.model].filter(Boolean))])
      }), 24 * hour, hour);
    } else {
      await Promise.all(jobs);
    }
  }
  function run() {
    if (!running) running = tick().finally(() => { running = null; });
    return running;
  }
  function snapshot() {
    const summarize = (state, interval, active = true) => ({
      status: !active ? "disabled" : state.at == null ? "checking" : now() - state.at > interval ? "stale" :
        state.problem ? "degraded" : "healthy",
      checkedAt: iso(state.at), lastSuccess: iso(state.lastSuccess), lastFailure: iso(state.lastFailure),
      issue: state.problem || null, durationMs: state.duration ?? null
    });
    const main = summarize(chat, 22 * minute, enabled());
    const triage = summarize(feedback, 7 * hour, enabled() && feedbackEnabled());
    const retirements = withWarnings(feed.entries || [], now());
    const calendarState = summarize(feed, 27 * hour);
    const status = main.status === "healthy" && !["healthy", "disabled"].includes(triage.status)
      ? (triage.status === "checking" ? "checking" : "degraded") : main.status;
    return { status, chat: { ...main, model: chat.model || chatModel(), outputTokens: chat.tokens || 0, estimatedCostUsd: chat.cost ?? null },
      feedback: { ...triage, model: feedback.model || feedbackModel() }, calendar: { ...calendarState, retirements } };
  }
  return { run, snapshot, recordFailure, start() {
    const poll = () => run().catch(() => log({ service: "monitor", status: "error" }));
    poll();
    const timer = setInterval(poll, minute);
    timer.unref();
    return () => clearInterval(timer);
  }};
}
