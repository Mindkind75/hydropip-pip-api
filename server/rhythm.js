import { rhythmSetupStatus } from "./rhythmSetup.js";
import { buildPestWatch } from './seasonalPests.js';
import { dateInZone, reminderInstant, zonedDate } from '../assets/js/reminder-schedule.js';

import {buildSeedPlan, findMatchingSeed, ownedPackCount} from './seedPlan.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export function buildRhythmOverview({ project, reminders = [], seeds = [], readings = [], seedDashboard = null, now = new Date(), timezone = 'UTC' } = {}) {
  const todayKey = dateInZone(now, timezone);
  const today = reminderInstant(dateInZone(now,timezone),timezone);
  const nextDay = new Date(dateInZone(now,timezone)+'T12:00:00Z');nextDay.setUTCDate(nextDay.getUTCDate()+1);
  const endOfToday = new Date(reminderInstant(nextDay.toISOString().slice(0,10),timezone).getTime()-1);
  const profile = project?.systemProfile || {};
  const activeReminders = reminders.filter((item) => item?.status === "active");
  const datedReminders = activeReminders.map((item) => ({ item, date: reminderDate(item,timezone) })).filter((entry) => entry.date).sort((a, b) => a.date - b.date);
  const nowCutoff = new Date(today.getTime() + (3 * DAY_MS));
  const nowTasks = datedReminders.filter((entry) => entry.date <= nowCutoff).slice(0, 5).map(({ item, date }) => ({
    id: item.id,
    title: item.title,
    category: item.category || "general",
    dueAt: date.toISOString(),
    overdue: date < today,
    canComplete: date <= endOfToday,
    repeat: item.repeat?.frequency || null
  }));
  if (!nowTasks.length && datedReminders[0]) {
    const { item, date } = datedReminders[0];
    nowTasks.push({ id: item.id, title: item.title, category: item.category || "general", dueAt: date.toISOString(), overdue: false, canComplete: date <= endOfToday, repeat: item.repeat?.frequency || null, nextUp: true });
  }

  const inventory = seeds.map((seed) => ({ ...seed, packsOnHand: ownedPackCount(seed) })).filter((seed) => seed.packsOnHand > 0);
  const activeCrops = seeds.filter(isCurrentGrowSeed);
  const currentCrops = activeCrops.map((seed) => ({
    seedId: seed.id,
    crop: seed.crop,
    variety: seed.variety || null,
    status: seed.status || "scheduled",
    plantingLocation: seed.plantingLocation,
    locationLabel: seed.plantingLocation === 'raised_bed' && seed.bedName ? seed.bedName : plantingLocationLabel(seed.plantingLocation),
    sowDate: seed.sowDate || null,
    seedsSown: seed.seedsSown ?? null,
    plantsPlanted: seed.plantsPlanted ?? null,
    plantedAt: seed.plantedAt || null,
    method: seed.method || null,
    sourceSeedId: seed.sourceSeedId || null,
    towerPositions: seed.towerPositions || [],
    expectedHarvestDate: seed.expectedHarvestDate || null,
    expectedHarvestEnd: seed.expectedHarvestEnd || null,
    nextSuccessionDate: seed.nextSuccessionDate || null,
    timingEstimated: seed.timingEstimateBasis === "crop_stage_estimate"
  })).sort((a, b) => String(a.locationLabel).localeCompare(String(b.locationLabel)) || String(a.crop).localeCompare(String(b.crop)));
  const readyRecommendations = [...(seedDashboard?.groups?.plantNow || []),
    ...(seedDashboard?.groups?.startNext || []).filter(item => calendarDay(item.bestSowDate) === todayKey)];
  const readySeedIds = new Set();
  const sowNow = readyRecommendations.map((recommendation) => {
    const owned = findMatchingSeed(inventory, recommendation.crop);
    return {
      crop: recommendation.crop,
      reason: recommendation.reason,
      bestSowDate: recommendation.bestSowDate,
      method: recommendation.method,
      methodLabel: recommendation.methodLabel,
      packsOnHand: Number(owned?.packsOnHand || 0),
      seedId: owned?.id || null
    };
  }).filter(item => {
    if (item.packsOnHand <= 0 || readySeedIds.has(item.seedId)) return false;
    readySeedIds.add(item.seedId); return true;
  }).sort((a, b) => b.packsOnHand - a.packsOnHand || a.crop.localeCompare(b.crop)).slice(0, 8);

  const turnoverDue = ["harvest_ready", "harvesting"].includes(String(profile.rhythmStage || "").toLowerCase())
    || activeCrops.some((seed) => ["harvest_ready", "harvesting"].includes(String(seed.status || "").toLowerCase()))
    || String(profile.systemStage || "").toLowerCase() === "resetting" || datedReminders.some(({ item, date }) => {
    const title = String(item.title || "").toLowerCase();
    return date <= new Date(today.getTime() + (21 * DAY_MS)) && /(turnover|reset|harvest|flip)/.test(title);
  });
  const transferChecks = activeCrops.map(seed => transferCheck(seed, { today, todayKey, turnoverDue }))
    .filter(Boolean).sort((a,b) => (a.checkDate || '9999').localeCompare(b.checkDate || '9999'));

  const comingNext = datedReminders.filter((entry) => entry.date > nowCutoff).slice(0, 4).map(({ item, date }) => ({
    type: "task",
    title: item.title,
    date: date.toISOString(),
    sourceId: item.id
  }));
  for (const seed of activeCrops.filter((item) => item?.succession && item?.sowDate)) {
    const next = nextSuccessionDate(seed, todayKey);
    if (!next) continue;
    comingNext.push({ type: "succession", title: `Succession sow ${seed.crop}`, date: next, sourceId: seed.id });
  }
  for (const item of (seedDashboard?.groups?.startNext || []).slice(0, 6)) {
    const owned = findMatchingSeed(inventory, item.crop);
    const day = calendarDay(item.bestSowDate);
    if (!owned || !day || day <= todayKey) continue;
    comingNext.push({ type: "season", title: `Start next: ${item.crop}`, date: day, sourceId: owned.id, detail: item.reason });
  }
  const uniqueComingNext = [];
  const seenComingNext = new Set();
  for (const item of comingNext) {
    const key = `${String(item.title || "").toLowerCase()}|${String(item.date || "").slice(0, 10)}`;
    if (seenComingNext.has(key)) continue;
    seenComingNext.add(key);
    uniqueComingNext.push(item);
  }
  uniqueComingNext.sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999")));

  const newestFirst = [...readings].reverse().sort((a, b) =>
    readingTime(b) - readingTime(a) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  function lastRecorded(...fields) {
    for (const record of newestFirst) {
      for (const field of fields) if (record[field]) return record[field];
    }
    return null;
  }
  const batch = {
    nutrientStage: lastRecorded('nutrientStage') || profile.nutrientStage || null,
    batchStartDate: lastRecorded('batchStartDate') || profile.batchStartDate || null,
    currentTankLevel: lastRecorded('approximateCurrentTankLevel', 'currentTankLevel', 'waterLevel') || profile.currentTankLevel || null,
    expectedRefillWindow: lastRecorded('expectedRefillWindow') || profile.expectedRefillWindow || null,
    dominantCropType: lastRecorded('dominantCropType') || profile.dominantCropType || null,
    lastRefillDate: readings.map(record => record.actualRefillDate).filter(Boolean).sort().at(-1) || null,
    source: newestFirst.length ? "grow_log" : "profile"
  };

  return {
    projectId: project?.id || null,
    generatedAt: new Date(now).toISOString(),
    profileReady: Boolean(profile.growZone && (profile.rhythmStage || profile.systemStage)),
    profile: {
      growZone: profile.growZone || null,
      systemStage: profile.systemStage || null,
      rhythmStage: profile.rhythmStage || null,
      location: profile.location || null,
      nutrientStage: profile.nutrientStage || null,
      batchStartDate: profile.batchStartDate || null,
      currentTankLevel: profile.currentTankLevel || null,
      expectedRefillWindow: profile.expectedRefillWindow || null,
      preferredTaskDay: profile.preferredTaskDays?.[0] || null,
      preferredTaskTime: profile.preferredTaskTime || null,
      lastMaintenanceDate: profile.lastMaintenanceDate || null
    },
    setup: rhythmSetupStatus({ profile, seeds }),
    summary: {
      nowCount: nowTasks.filter((item) => !item.nextUp).length,
      overdueCount: nowTasks.filter((item) => item.overdue).length,
      sowCount: sowNow.filter((item) => item.packsOnHand > 0).length,
      checkCount: transferChecks.length,
      currentCropCount: currentCrops.length
    },
    nowTasks,
    currentCrops,
    seedPlan: buildSeedPlan(seeds, seedDashboard?.groups, todayKey),
    pestWatch: buildPestWatch({profile,currentCrops,now,timezone}),
    sowNow,
    transferChecks,
    comingNext: uniqueComingNext.slice(0, 6),
    batch,
    turnover: {
      active: turnoverDue,
      title: turnoverDue ? "Tower turnover is part of this rhythm." : "Plan the next tower turnover before harvest ends.",
      detail: "At turnover, assess healthy mature plants individually. Suitable plants can continue in a raised bed while you recover the HydroPip media and start the next succession. Moving plants is optional, not required."
    }
  };
}

function isCurrentGrowSeed(seed) {
  const location = String(seed?.plantingLocation || "").toLowerCase();
  const status = String(seed?.status || "").toLowerCase();
  if (!["hydropip_tower", "nursery_for_hydropip", "raised_bed"].includes(location)) return false;
  return !["on_hand", "harvested", "failed", "needs_reorder", "finished"].includes(status);
}

function plantingLocationLabel(value) {
  return {
    raised_bed: "Garden bed",
    hydropip_tower: "HydroPip towers",
    nursery_for_hydropip: "Started for this grow"
  }[value] || "Current grow";
}

function transferCheck(seed, { today, todayKey, turnoverDue }) {
  if (seed.plantingLocation === "raised_bed") return null;
  if (seed.nextBedCheck) {
    const due = seed.nextBedCheck <= todayKey;
    return {seedId:seed.id, crop:seed.crop, kind:'bed_check', checkDate:seed.nextBedCheck, due,
      title:(due ? 'Bed check due for ' : 'Plan to check ') + seed.crop,
      detail:'Your check date is ' + seed.nextBedCheck + '. Inspect the plant and bed before deciding to move it.'};
  }
  const status = String(seed?.status || "").toLowerCase();
  const crop = String(seed?.crop || "Seedling");
  if (status === "sprouted") {
    return {
      seedId: seed.id,
      crop,
      kind: "seedling",
      title: `Check ${crop} before moving`,
      detail: "Look for several true leaves and roots that hold the media together. Move it into HydroPip or a suitable bed only when the plant and conditions are ready."
    };
  }
  if ((status === "sown" || status === "germinating") && daysSince(seed.sowDate, today) >= 7) {
    return {
      seedId: seed.id,
      crop,
      kind: "germination",
      title: `Check ${crop} establishment`,
      detail: "Confirm emergence and healthy roots first. This is a progress check, not an automatic transplant date."
    };
  }
  if (status === "growing" && turnoverDue) {
    return {
      seedId: seed.id,
      crop,
      kind: "turnover",
      title: `Assess mature ${crop} at turnover`,
      detail: "If it is healthy and suited to current outdoor conditions, it may continue in a raised bed while HydroPip is reset."
    };
  }
  if (status === "harvest_ready" || status === "harvesting") {
    return {
      seedId: seed.id,
      crop,
      kind: "harvest",
      title: `Review ${crop} for harvest or turnover`,
      detail: "Harvest what is ready. Decide whether healthy productive plants should stay, move to a suitable raised bed, or leave during the next tower reset."
    };
  }
  return null;
}

function nextSuccessionDate(seed, today) {
  const saved = calendarDay(seed.nextSuccessionDate);
  if (saved && saved >= today) return saved;
  const base = calendarDay(seed.sowDate);
  if (!base) return null;
  const rawInterval = Number(seed.successionIntervalDays || 21);
  const interval = Number.isFinite(rawInterval) ? Math.max(7, Math.min(90, Math.round(rawInterval))) : 21;
  const next = new Date(base + 'T12:00:00Z');
  const elapsed = (new Date(today + 'T12:00:00Z') - next) / DAY_MS;
  next.setUTCDate(next.getUTCDate() + Math.max(1, Math.ceil(elapsed / interval)) * interval);
  return next.toISOString().slice(0, 10);
}

// Planting dates are calendar days, not UTC instants. Keep them as date-only
// strings so both sides of the international date line see the saved day.
function calendarDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return null;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

function reminderDate(item,timezone='UTC') {
  if(item?.dueAt)return dateOrNull(item.dueAt);
  if(!item?.dueDate)return null;
  const [year,month,day]=item.dueDate.split('-').map(Number);
  try{return zonedDate({year,month,day,hour:9},item.timezone||timezone)}catch{return null}
}

function dateOrNull(value) {
  if (!value) return null;
  const date = value instanceof Date ? new Date(value) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function startOfDay(value) {
  const date = dateOrNull(value) || new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function daysSince(value, today) {
  const date = dateOrNull(value);
  return date ? Math.floor((today - startOfDay(date)) / DAY_MS) : -1;
}

function readingTime(reading) {
  return dateOrNull(reading?.takenAt || reading?.createdAt || reading?.batchStartDate)?.getTime() || 0;
}
