import {seedPlanningCatalog} from './pipData.js';

const families = ['lettuce','tomato','pepper','cucumber','squash','strawberry','bean','pea','basil','cilantro','parsley','dill','kale','mizuna','mustard','arugula','radish','carrot','okra','oregano','thyme','purslane','amaranth','spinach'];

export function cropKey(value) {
  const clean = String(value || '').toLowerCase()
    .replace(/\b(seed|seeds|packet|packets|pack|packs)\b/g, ' ')
    .replace(/\btomatoes\b/g, 'tomato').replace(/\bpotatoes\b/g, 'potato')
    .replace(/\bstrawberries\b/g, 'strawberry').replace(/\bradishes\b/g, 'radish')
    .replace(/\b(beans|greens|peas|peppers|cucumbers|carrots|onions|herbs)\b/g, word => word.slice(0, -1))
    .replace(/[^a-z0-9]+/g, ' ').trim();
  const catalogCrop = seedPlanningCatalog.crops.find(crop => crop.aliases.some(alias => clean === alias));
  if (catalogCrop) return catalogCrop.id;
  if (/\bmalabar spinach\b/.test(clean)) return 'malabar_spinach';
  if (/\bchard\b/.test(clean)) return 'chard';
  const family = families.find(family => clean.split(' ').includes(family));
  return family === 'bean' ? 'green_bean' : (family || clean);
}

export function ownedPackCount(seed) {
  if (!seed || (seed.plantingLocation || 'seed_vault') !== 'seed_vault') return 0;
  if (seed.packsOnHand == null || seed.packsOnHand === '') {
    // Older vault entries recorded ownership without a packet count.
    return seed.status === 'needs_reorder' ? 0 : 1;
  }
  const count = Number(seed.packsOnHand);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

export function findMatchingSeed(seeds, crop) {
  const key = cropKey(crop);
  return key && seeds.find(seed => cropKey(seed.crop) === key);
}

export function buildSeedPlan(seeds, groups, today) {
  const planted = seeds.filter(seed => ['hydropip_tower','nursery_for_hydropip','raised_bed'].includes(seed.plantingLocation)
    && !['on_hand','needs_reorder','failed','harvested','finished'].includes(seed.status))
    .map(({id,crop,variety,plantingLocation}) => ({seedId:id,crop,variety,plantingLocation}));
  const owned = [], missing = [], seen = new Set();
  for (const [group, items] of [['now', groups?.plantNow || []], ['next', groups?.startNext || []]]) {
    for (const item of items) {
      const crop = item.crop, key = cropKey(crop), day = item.bestSowDate;
      if (!key || seen.has(key)) continue;
      if (group === 'next' && day && (!/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        Number.isNaN(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day || day < today)) continue;
      seen.add(key);
      const packets = seeds.filter(seed => ownedPackCount(seed) > 0 && cropKey(seed.crop) === key);
      const entry = {crop, timing:day === today ? 'now' : group, bestSowDate:day || null, reason:item.reason || null};
      if (packets.length) {
        for (const pack of packets) {
          owned.push({...entry, seedId:pack.id, variety:pack.variety || null, packsOnHand:pack.packsOnHand ?? null});
        }
      } else {
        const url = new URL('https://www.amazon.com/s?tag=hydrpip200202-20');
        url.searchParams.set('k', crop.replace(/^supported\s+/i, '') + ' seeds');
        missing.push({...entry, amazonUrl:url.toString()});
      }
    }
  }
  return {planted, owned, missing};
}
