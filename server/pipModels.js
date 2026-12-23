// A pinned Render environment variable survives a normal deploy. Migrate both
// retired aliases while preserving a deliberate, supported operator override.
export const defaultModel = "gpt-6-luna";
export const retiredMini = /^gpt-5-mini(?:-2025-08-07)?$/;
export function activeModel(value) {
  const name = String(value || "").trim();
  return !name || retiredMini.test(name) ? defaultModel : name;
}
export function chatModel() { return activeModel(process.env.PIP_MODEL); }
export function feedbackModel() { return activeModel(process.env.PIP_FEEDBACK_MODEL || chatModel()); }
