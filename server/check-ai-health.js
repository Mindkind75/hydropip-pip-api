import { pathToFileURL } from "node:url";

export const statusUrl = "https://hydropip-pip-api.onrender.com/api/pip/ai-health";
const periods = {chat: 22, feedback: 420, calendar: 1620};

// Read cached evidence only. Neither the operator nor CI needs a provider key.
export function inspectHealth(data, now = Date.now()) {
  const problems = [];
  if (!data?.ok || data?.status !== "healthy") problems.push("AI status " + (data?.status || "missing"));
  for (const [name, minutes] of Object.entries(periods)) {
    const part = data?.[name];
    if (part?.status !== "healthy") problems.push(name + " " + (part?.status || "missing") + " " + (part?.issue || ""));
    const age = now - Date.parse(part?.lastSuccess);
    if (!Number.isFinite(age) || age > minutes * 60000 || age < -120000) problems.push(name + " missing or stale evidence");
  }
  if (!(data?.chat?.outputTokens > 0) || !data?.chat?.model || !data?.feedback?.model) problems.push("missing generation evidence");
  if (!Array.isArray(data?.calendar?.retirements)) problems.push("missing retirement calendar");
  const deadlines = data?.calendar?.retirements?.filter(entry => entry.warning) || [];
  for (const entry of deadlines) {
    if (entry.warning === "retired") problems.push(entry.model + " reached shutdown");
  }
  return { problems, deadlines };
}

async function run() {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(statusUrl, {signal:AbortSignal.timeout(18000), cache:"no-store",redirect:"error"});
      const data = await response.json();
      const report = inspectHealth(data);
      if (!response.ok) report.problems.push("HTTP " + response.status);
      if (!report.problems.length || attempt === 3) {
        console.log(JSON.stringify({ at: new Date().toISOString(), ...report, chat: data.chat, feedback: data.feedback, calendar: data.calendar }));
        if (report.problems.length) process.exitCode = 1;
        return;
      }
    } catch (error) {
      if (attempt === 3) {
        console.error("Could not read Pip status after three attempts", error.cause?.code || error.name);
        process.exitCode = 2;
        return;
      }
    }
    await new Promise(resolve => setTimeout(resolve, 12000));
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await run();
