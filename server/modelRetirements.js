export const calendarUrl = "https://developers.openai.com/api/docs/deprecations.md";
const day = 86_400_000;

// Match only the affected-model column. The same ID in the replacement column
// is not a retirement notice. Keep snapshots distinct from their aliases.
export function readRetirements(markdown, models) {
  const wanted = new Set(models);
  const dates = new Map();
  let table = false, valid = 0;
  for (const raw of markdown.split(/\r?\n/)) {
    if (!raw.trim().startsWith("|")) { table = false; continue; }
    const cells = raw.split("|").slice(1).map(s => s.replace(/<[^>]*>|\*/g, "").trim());
    const [date, affected] = cells;
    if (/^shutdown date$/i.test(date)) {
      table = /^affected model/i.test(affected);
      continue;
    }
    if (!table || !affected || /^-+$/.test(date)) continue;
    const deadline = Date.parse(date + " UTC");
    const names = Array.from(affected.matchAll(/`([^`]+)`/g), x => x[1]);
    if (Number.isFinite(deadline) && names.length) valid++;
    for (const model of names) {
      if (!wanted.has(model)) continue;
      if (!Number.isFinite(deadline)) throw Error("Unrecognized retirement date");
      const shutdown = new Date(deadline).toISOString().slice(0, 10);
      if (!dates.has(model) || dates.get(model).shutdown > shutdown) {
        dates.set(model, { model, shutdown });
      }
    }
  }
  if (!valid) throw Error("No recognized retirement table");
  return Array.from(dates.values());
}

export function withWarnings(entries, now) {
  const today = Date.parse(new Date(now).toISOString().slice(0, 10));
  return entries.map(entry => {
    const days = Math.round((Date.parse(entry.shutdown) - today) / day);
    const warning = days <= 0 ? "retired" : days <= 30 ? "30-day" : days <= 60 ? "60-day" : days <= 90 ? "90-day" : null;
    return { ...entry, days, warning };
  });
}

export async function downloadRetirements(models) {
  const response = await fetch(calendarUrl, {
    headers: { Accept: "text/markdown" }, signal: AbortSignal.timeout(12_000)
  });
  if (!response.ok) throw Error("Provider calendar unavailable");
  return readRetirements(await response.text(), models);
}
