import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cropType, cropSymbol} from '../assets/js/garden-art.js';

const {crops} = JSON.parse(readFileSync(new URL('../data/seed-planning.json', import.meta.url), 'utf8'));
for (const {id, label, aliases} of crops) {
  const type = cropType({crop:label});
  assert.notEqual(type, 'sprout', label);
  assert.ok(cropSymbol(type).includes('id="garden-crop-' + type + '"'));
  for (const crop of [id, ...aliases]) assert.equal(cropType({crop}), type, crop);
}

const examples = {
  beet:['Beets', 'Beetroot', 'Golden Beet', 'Beat'],
  carrot:['Purple Carrots', 'Nantes', 'Carrot – Danvers'],
  radish:['Radishes', 'Watermelon Radish'],
  yam:['Sweet potatoes'], scallion:['Green onions'], chive:['Garlic chives'],
  tomato:['Cherry Tomatoes', 'Grape Tomato'], pepper:['Jalapeño', 'Bell peppers'],
  chard:['Silverbeet'], lettuce:['Romaine', 'Buttercrunch'],
  bokchoy:['Pak-Choi', 'Bok Choy'], mint:['Peppermint', 'Spearmint'],
  sprout:['', 'Unknown', 'Pineappleweed', 'Beetle', 'Carrotwood', 'constructor', '<svg onload="alert(1)">']
};
const drawings = new Set();
for (const [type, labels] of Object.entries(examples)) {
  for (const crop of labels) assert.equal(cropType({crop}), type, crop);
  drawings.add(cropSymbol(type).replace(/id="[^"]+"/, ''));
}
assert.equal(drawings.size, Object.keys(examples).length);
assert.equal(cropType({crop:'Carrot',variety:'Red Pepper'}), 'carrot');
assert.equal(cropType({crop:'Herb',variety:'Thai Basil'}), 'basil');
assert.equal(cropSymbol('"><script>'), '');
console.log('PASS Garden Mode crop drawings, planning aliases, varieties and fallback');
