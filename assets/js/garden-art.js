// Original 50-unit drawings for 24–36px Garden Mode controls.
// User text never becomes SVG or a fragment ID.
const crops = new Map();
const names = new Map();
function add(id, aliases, draw) {
  crops.set(id, draw);
  for (const name of [id, ...aliases.split('|').filter(Boolean)]) {
    names.set(name, id);
    names.set(name + 's', id);
  }
}

function identify(label) {
  const words = String(label || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().match(/[a-z]+/g) || [];
  // Prefer phrases like "garlic chives" and "watermelon radish" to single words.
  for (let size = Math.min(3, words.length); size > 0; size--) {
    for (let i = 0; i <= words.length - size; i++) {
      const match = names.get(words.slice(i, i + size).join(' '));
      if (match) return match;
    }
  }
}

export function cropType({crop, variety}) {
  return identify(crop) || identify(variety) || 'sprout';
}

export function cropSymbol(id) {
  const draw = crops.get(id);
  if (!draw) return '';
  return `<symbol id="garden-crop-${id}" viewBox="0 0 50 50"><g stroke-linejoin="round" stroke-linecap="round">${draw()}</g></symbol>`;
}

const pine = '#185539', leaf = '#399536', lime = '#8ecb37', light = '#dbf581';
const p = (d, fill, stroke, width = 1.5) =>
  `<path d="${d}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${width}"` : ''}/>`;
const pen = (d, stroke, width = 2) => p(d, 'none', stroke, width);
const oval = (x, y, rx, ry, fill, stroke) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="1.5"` : ''}/>`;
const dot = (x, y, r, fill, stroke) => oval(x, y, r, r, fill, stroke);
const at = (x, y, angle, scale, body) =>
  `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})">${body}</g>`;
const repeat = (n, fn) => Array.from({length:n}, (_, i) => fn(i)).join('');
const shine = (x,y,angle = 28) => at(x,y,angle,1,oval(0,0,2,4,'#fff6cc'));

// Roots and bulbs
const tops = (stalk = pine) =>
  pen('M25 23L13 10M25 23V6M25 23L37 10',stalk,3) +
  p('M20 16Q5 18 7 6Q18 5 20 16Z',leaf,pine) +
  p('M25 15Q15 5 26 1Q34 6 25 15Z',lime,pine) +
  p('M30 16Q32 5 43 6Q43 17 30 16Z',leaf,pine);
add('beet', 'beetroot|beat|chioggia|detroit dark red', () =>
  tops('#95254c') +
  p('M25 19C6 14 2 36 21 41Q26 42 26 48L30 42C49 35 42 14 25 19Z','#93214f','#651943') +
  p('M12 28Q13 18 25 20Q35 17 37 25Q29 38 13 33Z','#d53466') +
  pen('M15 27Q16 23 21 23','#ffadb0',2.8) + pen('M26 38L33 35M31 30L37 28','#f47889',1.4));
add('carrot', 'nantes|danvers|chantenay|imperator|scarlet nantes', () =>
  at(25,25,43,1,
    p('M-2 -10Q-18 -18 -10 -21L-5 -19Q-7 -29 -1 -28Q2 -28 2 -20Q14 -28 11 -19L3 -10Z',leaf,pine) +
    pen('M0 -11L-1 -23M1 -12L7 -19M-2 -12L-9 -18',lime,2.5) +
    p('M-10 -8C-10 -16 10 -16 10 -8Q9 7 1 28Q0 30 -2 27Q-10 4 -10 -8Z','#ec6614','#a44413') +
    p('M-8 -8Q-7 -14 3 -11Q6 -5 -1 24Q-7 8 -8 -8Z','#ff9d1c') +
    pen('M-9 -5H-2M3 1L8 0M-6 7H-1M2 13L5 12','#bc4b13',1.8) +
    pen('M-6 -9L-2 -10M-5 0L-4 3','#ffe28a',2.4)));
add('parsnip', 'hollow crown', () =>
  at(25,25,-26,1,
    p('M-3 -11L-15 -16L-12 -20L-6 -18L-5 -24L2 -23L3 -17L10 -22L14 -16L3 -10Z',leaf,pine) +
    p('M-11 -9Q-10 -15 0 -13Q13 -15 11 -6L5 7L0 25Q-2 25 -6 6Z','#fae6a3','#a46928') +
    p('M1 -11Q12 -12 9 -6L3 8L0 21Z','#dab368') +
    pen('M-9 -5L-3 -4M4 2L8 1M-5 7L-1 7','#bf873a')));
add('radish', 'radishes|daikon|watermelon radish|french breakfast', () =>
  at(25,25,21,1,at(-25,-25,0,1,
    tops() + p('M25 18C6 15 5 36 19 40L24 42L29 48L29 42C48 37 43 15 25 18Z','#fff7dd','#924034') +
    p('M11 31C8 13 41 12 40 30Q33 37 25 33Q17 30 11 31Z','#ef2544') +
    pen('M15 27Q16 23 21 22','#ffd4c5',3))));
add('turnip', 'rutabaga|swede|hakurei|purple top', () =>
  tops() + p('M25 19C1 15 1 37 19 41L25 47L29 42C48 38 51 15 25 19Z','#ffefcb','#76405c') +
  p('M8 30Q7 17 25 19Q43 17 43 30Q33 28 29 32Q16 34 8 30Z','#9146a5') +
  pen('M13 26Q16 22 21 23','#f4abff',3) + pen('M30 38L35 36','#cc9657'));
add('potato', 'potatoes|yukon gold|russet', () =>
  p('M10 18C12 4 41 2 44 18Q49 36 31 40Q20 48 8 40C0 33 4 25 10 18Z','#cf862e','#8e4d20') +
  p('M12 19C16 6 38 6 39 16Q42 28 25 34Q14 40 7 34Q5 26 12 19Z','#f7c461') +
  pen('M17 16L23 13','#ffedab',3) + [[15,28],[33,18],[23,38],[26,23],[37,30]].map(([x,y])=>dot(x,y,1.8,'#925527')).join(''));
add('yam', 'sweet potato|sweet potatoes|sweetpotato|sweetpotatoes|batata', () =>
  p('M2 45C12 36 6 21 24 14Q40 10 45 4L42 17C41 32 30 40 16 41Z','#a93252','#70213a') +
  p('M6 42C15 36 9 22 27 15L41 9Q33 28 23 31Z','#dc5c63') +
  oval(34,28,11,13,'#f09127','#872638') + oval(34,28,8,10,'#ffbd43') +
  pen('M29 27L32 22M15 29L18 24','#ffe7a2',2.6));
add('onion', 'shallot|bulb onion|vidalia', () =>
  p('M21 3L24 7L27 2L30 4L27 10C28 17 45 19 44 32Q43 44 25 45Q6 44 6 31C6 19 23 15 21 3Z','#d57f26','#8d481b') +
  p('M24 11C20 21 3 28 16 40Q25 46 32 38Q39 28 24 11Z','#ffbc45') +
  pen('M24 15Q12 30 21 40M28 18Q40 31 32 40','#ffec9c',2.5) +
  pen('M21 45L19 47M25 45V48M29 45L31 47','#a86d31'));
add('garlic', 'garlic bulb', () =>
  p('M21 4L27 3Q25 19 36 19C49 23 47 44 35 42Q26 48 17 43C1 45 1 22 14 19Q24 17 21 4Z','#ead6d8','#865780') +
  p('M23 16Q9 22 11 37Q5 34 9 25Q12 20 23 16M26 16Q39 26 31 42L19 42Q12 30 26 16Z','#fffaec') +
  pen('M21 19Q7 33 17 42M28 19Q41 32 32 43M25 24Q20 33 24 41','#ae7d9f'));
const blades = (color,base) =>
  p('M20 37L4 10L11 8L22 28L15 3L22 2L26 25L30 5L37 6L30 27L41 13L46 16L30 39Z',color,pine) +
  pen('M19 7L25 31M33 11L28 30M10 13L20 31',lime,2.6) + base;
add('scallion', 'green onion|spring onion|bunching onion|welsh onion', () =>
  blades('#288253',p('M16 28L22 26L23 32L26 26L30 29L34 27L32 43Q29 49 26 44Q22 49 19 43Z','#edffd3','#467539') +
    pen('M25 33L26 44','#81aa5e')));
add('leek', '', () => at(23,26,32,.98,at(-25,-25,0,1,blades('#247d69',
  p('M17 24L24 28L32 22L32 45Q26 48 18 45Z','#bcd874','#3b7656') +
  p('M20 30L28 34L29 45H20Z','#fffde0')))));
add('chive', 'garlic chive|onion chive', () =>
  pen('M20 44Q16 18 6 11M22 45L20 4M26 45L32 7M29 45Q33 25 44 17M25 45L12 20M30 45L41 32',pine,3.8) +
  pen('M23 45L25 23M19 44L10 27M27 44L37 15',lime,3) +
  dot(32,10,7,'#9455b5','#653686') + dot(29,8,3,'#ebb8f3') + dot(35,11,2,'#c387e8'));

// Fruiting crops. Use the harvested shape so each type reads in a tiny pot.
const calyx = p('M24 12Q26 8 24 3L29 3L28 11L39 9L32 15L37 20L26 17L20 22L20 16L10 15L19 11L15 7Z','#50a035',pine);
add('tomato', 'tomatoes|cherry tomato|cherry tomatoes|grape tomato|grape tomatoes|beefsteak|san marzano|sungold|brandywine|roma tomato', () =>
  p('M25 13C0 2 -4 44 22 45Q45 48 46 27Q46 6 25 13Z','#cb2820','#9b271e') +
  oval(22,26,17,15,'#fb4930') + p('M15 15Q30 8 32 23Q20 35 8 27Z','#ff6741') +
  calyx + shine(12,23,34) + dot(11,29,1.4,'#ffdab1'));
add('pepper', 'bell pepper|sweet pepper|hot pepper|jalapeno|habanero|chile|chili|chilli|cayenne|capsicum|poblano|serrano|pepperoncini|shishito|paprika', () =>
  p('M18 16Q28 12 22 4L27 2Q34 9 29 15L35 19L14 21Z',leaf,pine) +
  p('M25 16C7 6 3 21 8 34Q10 47 20 42Q25 48 32 42Q42 45 43 29C48 10 32 10 25 16Z','#c91e1b','#941c19') +
  p('M14 39Q5 16 16 16Q21 16 19 24L19 39ZM23 41Q17 20 25 17Q35 17 30 39Q28 43 23 41M34 17Q44 15 39 31L35 37Z','#fb5031') +
  pen('M13 27L13 21M25 25L26 21','#ffdb92',3));
add('eggplant', 'aubergine|brinjal', () =>
  p('M34 9Q44 10 43 22C41 42 16 54 6 40Q-2 27 17 21Q25 19 28 13Z','#532976','#371d51') +
  p('M37 15C37 31 11 47 6 36Q3 27 17 23Q28 20 31 14Z','#8c49b8') +
  pen('M11 32Q13 28 19 27','#e9bcf3',3) +
  p('M34 10L39 3L44 5L39 11Q48 12 46 24L39 20L34 24L31 17L21 17Q25 8 34 10Z',leaf,pine));
add('tomatillo', 'husk tomato|mexican husk tomato', () =>
  p('M23 15L24 3L28 3L28 15Q51 11 43 37L32 45L12 41Q-2 19 23 15Z','#ecd279','#917536') +
  dot(25,29,16,lime,pine) + shine(17,22) +
  p('M25 13L8 39Q-2 9 25 13Q51 10 42 38Z','#cede76','#708532'));
add('strawberry', 'strawberries|alpine strawberry', () =>
  p('M24 14Q47 6 43 26Q39 39 26 47Q12 43 6 24Q4 8 24 14Z','#d61c36','#9f1830') +
  p('M23 14Q40 12 36 26Q32 38 22 42Q8 32 8 22Q8 10 23 14Z','#ff4841') +
  [[12,22],[20,25],[29,23],[37,21],[16,31],[26,31],[34,30],[24,39]].map(([x,y])=>oval(x,y,1.5,2,'#ffe481')).join('') +
  calyx + shine(14,18,55));
const slender = (skin,lit,detail) => at(25,25,43,1,
  p('M-8 -15Q-6 -26 3 -23Q12 -21 8 -11Q5 1 9 14Q11 25 -2 24Q-11 23 -10 13Q-7 2 -8 -15Z',skin,pine) +
  p('M-6 -16Q-3 -23 2 -20Q-3 -6 2 20Q-10 23 -7 9Z',lit) + detail);
add('cucumber', 'cuke|gherkin|pickling cucumber|lemon cucumber|cornichon', () =>
  slender('#197349','#60ad35',pen('M-4 -14V-6M-5 5L-5 12','#bded66',2.7) +
  [[3,-14],[0,-7],[3,1],[-1,8],[5,14],[-3,18]].map(([x,y])=>dot(x,y,1.3,light)).join('')));
add('zucchini', 'courgette|zucchini squash', () =>
  slender('#246446','#368e53',pen('M-2 -17Q-3 0 -1 19M4 -15Q1 -1 5 18','#98c957',2.1) +
  p('M-8 -15L-4 -21L-5 -26L3 -26L4 -20L8 -15L1 -17L-2 -13L-4 -17Z','#a1b846',pine)));
add('squash', 'squashes|summer squash|crookneck|butternut|acorn squash|gourd|pattypan', () =>
  p('M20 20Q18 6 29 7Q39 6 43 16L39 20Q33 17 31 21Q32 50 12 44Q2 42 5 31Q9 24 20 20Z','#efa521','#ad6617') +
  p('M21 22Q20 5 31 9Q34 12 26 16C27 39 13 47 7 37Q5 29 21 22Z','#ffdc49') +
  pen('M11 34Q13 30 18 28','#fffaba',3.2) +
  p('M37 18L43 14L46 19L40 22Z',leaf,pine));
add('pumpkin', 'jack o lantern', () =>
  p('M21 17Q25 10 17 6L22 2Q30 4 29 17Z','#648538',pine) +
  oval(25,28,22,15,'#e86317','#a84014') + oval(24,28,15,17,'#ff9021','#b74c10') +
  oval(25,28,8,17,'#ffad1e','#d45515') + pen('M9 24L12 20M21 24L23 17','#ffe487',3));
add('watermelon', 'water melon', () =>
  at(25,23,-25,1,
    p('M-23 0L0 -20L23 0C21 29 -21 29 -23 0Z','#75bc37',pine) +
    p('M-21 -1L0 -19L21 -1C19 23 -19 23 -21 -1Z','#fff8c6') +
    p('M-20 -2L0 -19L20 -2C14 17 -14 17 -20 -2Z','#fa4344') +
    [[-11,0],[-5,-6],[1,3],[5,-7],[11,0]].map(([x,y])=>oval(x,y,1.6,2.2,'#48272b')).join('')));
add('melon', 'cantaloupe|muskmelon|honeydew|rockmelon', () =>
  dot(21,22,18,'#94a548','#426236') + pen('M20 6Q5 22 20 38M23 6Q38 22 23 38M4 20L37 20M21 8L26 3','#d2e274',2.5) +
  p('M9 29Q38 32 45 14Q51 47 21 46Z','#98b64c',pine) +
  p('M11 30Q32 31 44 16Q41 38 21 42Z','#ffa343','#ffe990',2.2));
add('okra', 'ladies finger|lady finger', () => at(25,25,39,1,
  p('M-3 -26H3L4 -21L10 -15L1 28Q-2 26 -10 -15L-4 -21Z','#4b922c',pine) +
  p('M0 24L-7 -14L0 -19L4 -14Z',lime) + pen('M0 16L-2 -13M-8 -15L8 -15',light)));
add('corn', 'sweetcorn|maize|popcorn', () => at(25,25,28,1,
  oval(0,-3,11,21,'#ffbc17','#bf7410') +
  repeat(5,i=>pen(`M-9 ${i*6-13}q9 4 18 0`,'#e3870d',1.6)) +
  pen('M-4 -19L-5 7M2 -21L2 9','#fff38d',2.4) +
  p('M-4 23Q-18 10 -17 -9Q-4 -2 1 11Q6 -6 17 -10Q15 10 4 23Z',leaf,pine) +
  p('M1 20Q1 7 14 -5Q12 9 1 20Z',lime)));
add('bean', 'green bean|snap bean|string bean|edamame|soybean|yardlong|haricot|cowpea', () =>
  p('M5 44Q18 33 16 21Q18 8 33 9L38 3L42 6L36 12Q24 14 24 23Q24 39 5 44Z',lime,pine) +
  p('M8 46Q31 32 32 17L36 10L41 12Q41 42 8 46Z',leaf,pine) +
  pen('M12 39Q21 29 20 22Q21 14 29 12',light) + pen('M22 40Q35 32 36 19',lime));
add('pea', 'sugar snap|snow pea|snap pea|mange tout|mangetout|garden pea', () =>
  p('M3 44Q11 33 11 24Q19 12 34 10L39 4L44 6L40 12Q46 37 3 44Z',leaf,pine) +
  p('M6 42Q9 18 32 13Q35 38 6 42Z','#d9f389') +
  [[13,34],[21,26],[30,18]].map(([x,y])=>dot(x,y,6,lime,pine)+dot(x-2,y-2,1.9,light)).join('') +
  pen('M14 42Q35 35 39 19',lime,2.5));

// Greens, heads and stalks
const smooth = 'M0 0Q-18 -3 -9 -21Q-3 -34 5 -27Q19 -9 0 0Z';
const heart = 'M0 -3Q-14 3 -11 -12Q-9 -22 0 -30Q10 -24 12 -11Q13 2 0 -3Z';
const frill = 'M0 0Q-10 -2 -8 -8Q-16 -13 -10 -17Q-15 -25 -7 -25Q-2 -34 4 -28Q13 -29 10 -20Q16 -13 9 -11Q10 -3 0 0Z';
const jagged = 'M0 0L-9 -6L-4 -10L-10 -17L-5 -16L-8 -24L-4 -21L0 -31L6 -23L4 -20L10 -21L6 -14L11 -16L7 -7Z';
const blade = (d, fill, vein, border = pine) =>
  p(d,fill,border) + pen('M0 6V-23M0 -7L-6 -13M0 -11L6 -17',vein,2.2);
const bunch = (d, colors, stems, border) => [-36,36,0].map((angle,i) =>
  at(25,39,angle,i===2 ? 1.19 : 1,blade(d,colors[i],stems[i] || stems[0],border))).join('');
add('lettuce', 'romaine|buttercrunch|butterhead|iceberg|bibb|salad greens|salad bowl|mesclun|oakleaf|little gem|salad mix|looseleaf|lollo rosso', () =>
  repeat(6,i=>at(25,25,60*i,.8,blade(frill,i%2 ? '#8dc83a' : '#59a632','#d5ed76','#427921'))) +
  repeat(3,i=>at(25,25,35+120*i,.59,blade(frill,'#c9e94b','#fff4a3','#739a26'))) +
  dot(25,25,5,'#e6ef77','#a8bd2b'));
add('kale', 'lacinato|dinosaur kale|cavolo nero|red russian', () =>
  bunch('M0 0Q-10 -1 -7 -7Q-13 -10 -8 -14Q-14 -16 -8 -20Q-12 -26 -5 -25Q0 -35 6 -26Q11 -26 8 -19Q15 -15 9 -12Q11 -6 6 -6Q7 -1 0 0Z',
    ['#27734b','#215e48','#37864f'],['#b1de71']));
add('collard', 'collard green|collards', () =>
  bunch(smooth,['#195e4b','#398648','#589d56'],['#c6ec97']));
add('spinach', 'malabar|malabar spinach|water spinach|bloomsdale', () =>
  at(24,27,-55,.84,blade(heart,'#3f923b',lime)) +
  at(22,39,29,1.29,blade(heart,'#267c40','#b5e46a')) +
  pen('M14 45L24 35','#44812a',3.5));
add('chard', 'swiss chard|silverbeet|rainbow chard|leaf beet', () =>
  bunch(frill,['#377e52','#25684d','#225d43'],['#ffc831','#ff8244','#ff4663']) +
  pen('M25 46L25 25','#ff4663',4.8));
add('mustard', 'mustard greens|mustard green|red mustard', () =>
  bunch(jagged,['#5f923f','#983f5c','#833751'],['#d6ee83','#f4ad91','#ffbb77'],'#594235'));
add('arugula', 'rocket|roquette|rucola', () =>
  [-28,21].map((a,i)=>at(23,39,a,1.15,
    p('M0 0L-6 -6Q-10 -12 -2 -10Q-15 -21 -3 -17C-15 -35 13 -37 4 -18Q16 -22 3 -10Q11 -13 7 -6Z',i?lime:leaf,pine) +
    pen('M0 7V-24',i?'#397628':light,2.5))).join(''));
add('mizuna', 'kyona|japanese mustard', () =>
  [-37,35,-17,13,0].map((a,i)=>at(25,40,a,i>1?1.1:.94,
    p('M0 0L-5 -9L-1 -7L-6 -18L-2 -15L-5 -27L-1 -22L0 -33L4 -19L7 -22L2 -12L6 -14L3 -5Z',i%2?lime:leaf,pine) +
    pen('M0 6L0 -21',light))).join(''));
add('bokchoy', 'bok choy|bok choi|pak choi|pak choy|pac choi|pac choy|pakchoi|bokchoi|pakchoy|tatsoi|chinese cabbage', () =>
  [-35,33,0].map((a,i)=>at(25,42,a,i===2?1.05:.92,
    oval(0,-26,10,12,[leaf,'#277c42','#59a838'][i],pine) +
    p('M-6 -14L-1 -27Q-2 -19 7 -12L7 -5Q7 4 0 4Q-8 4 -6 -14Z',i===2?'#fbffd9':'#d4eda6','#50823e',1.2))).join(''));
add('cabbage', 'napa|savoy cabbage|kraut', () =>
  dot(25,23,18,'#c0de64','#38722a') +
  p('M13 18Q17 7 31 9L24 15L35 16L26 22Z','#e1f597') +
  p('M24 44Q14 29 46 15Q51 44 24 44Z','#67a635',pine) +
  p('M31 44Q25 20 4 16Q-1 47 31 44Z','#83bd3c',pine) +
  pen('M13 27L26 41M18 33L18 28M31 37L40 25','#d9f994',2.6));
add('radicchio', 'chicory|endive|escarole|frisee', () =>
  oval(25,24,17,21,'#902456','#682045') +
  p('M25 46Q3 39 6 14Q22 16 27 32Q35 15 43 14Q45 39 25 46Z','#be3965','#792144') +
  pen('M24 44Q25 34 11 22M22 36L13 33M26 43L38 24M27 31L32 12M21 16L27 22','#fff2bd',3.5));
const curds = (base,mid,lit,edge) =>
  [[13,23],[36,23],[24,15],[10,19],[38,17],[18,13],[29,12],[24,23]].map(([x,y],i) =>
    dot(x,y,7.7,i<3?base:mid,edge)+oval(x-2,y-3,3.5,2.5,lit)).join('');
add('broccoli', 'broccolini|broccoli raab|broccoli rabe|rapini', () =>
  p('M18 44L18 34L7 22L14 16L21 25V16H30V26L38 17L43 22L31 35L32 44Z','#7ab937',pine) +
  pen('M23 41L23 30M28 35L34 29',light,3) +
  curds('#195d3f','#308442','#62bb40',pine));
add('cauliflower', 'romanesco', () =>
  curds('#ebc479','#ffedbc','#fffef5','#b69951') +
  p('M25 44Q8 45 3 23Q24 28 25 39Q32 25 47 22Q44 40 25 44Z',leaf,pine) +
  pen('M12 31L24 42M28 41L38 31',lime));
add('brussels', 'brussel|brussels sprout|brussel sprout', () =>
  pen('M19 46L32 4','#50772c',7) +
  [[18,16],[35,17],[31,33],[14,34]].map(([x,y])=>dot(x,y,9,lime,pine) +
    at(x,y,0,1,p('M-8 -2Q0 -1 4 7Q-6 10 -8 -2Z',leaf) + pen('M-3 -5Q4 -7 5 -1',light))).join(''));
add('kohlrabi', 'german turnip', () =>
  tops() + pen('M11 31L3 24M39 31L47 23M25 42L23 47',pine,3) +
  oval(25,31,16,13,'#a9d159',pine) + pen('M13 30Q16 22 24 22','#e7ffab',3) +
  pen('M28 40Q35 39 38 33','#5f923e',3));
add('celery', 'celeriac', () =>
  at(25,43,-32,.93,blade(frill,leaf,lime)) + at(24,40,30,1,blade(frill,leaf,lime)) +
  at(24,32,0,.95,blade(frill,lime,light)) +
  p('M10 21L19 24L23 34L22 17L28 21L29 32L34 24L40 20L31 45L19 45Z','#afd354','#48853e') +
  pen('M16 29L21 43M25 28V42M35 28L30 41',light,2.5));
add('asparagus', '', () =>
  [-18,1,19].map((a,i)=>at(23,44,a,i===1?1:.85,
    p('M-4 1V-33L0 -42L4 -33V1Z',i===1?lime:leaf,pine) +
    pen('M-4 -32L0 -28L4 -32M-4 -23L0 -19L4 -23M-4 -13L0 -9L4 -13',light))).join(''));
add('amaranth', 'amaranthus|calaloo|callaloo', () =>
  bunch(heart,['#b63965','#8d2659','#c73164'],['#ffad9a'],'#6f2451'));

add('watercress', 'water cress|cress|garden cress', () =>
  pen('M20 45L26 13M23 34L40 23M23 30L12 19M21 39L9 31',leaf,3.6) +
  [[11,16],[26,10],[39,21],[12,32],[29,32]].map(([x,y],i)=>
    dot(x,y,8.3,i%2?leaf:'#76bd44',pine)+pen(`M${x} ${y+5}v-6`,light,2.5)).join(''));
add('sorrel', 'red veined sorrel|blood dock', () =>
  [-28,24].map((a,i)=>at(25,39,a,1,
    p('M0 -7L-10 0Q-14 -23 0 -37Q14 -23 10 0Z',i?'#9ac836':'#71b950',pine) +
    pen('M0 7V-32M0 -15L-7 -22M0 -11L7 -18M0 -23L4 -26','#a72145',2.4))).join(''));
add('microgreen', 'micro green|micro mix', () =>
  [-25,0,25].map((angle,i)=>at(25,42,angle,i===1?1:.8,
    pen('M0 0V-25','#9e3355',3.4) +
    p('M0 -21Q-17 -23 -10 -33Q-3 -38 0 -29Q6 -39 11 -33Q16 -22 0 -21Z',i===1?lime:leaf,pine))).join('') +
    pen('M10 44H40','#84623d',4));

// Herbs
const rosette = (d, colors, vein) => [-57,56,135,224,0].map((angle,i)=>
  at(25,24,angle,[.83,.83,.73,.73,.7][i],blade(d,colors[i%colors.length],vein))).join('');
add('basil', 'genovese|thai basil|sweet basil|holy basil|tulsi|lemon basil', () =>
  rosette('M0 0C-17 -1 -16 -25 0 -29C16 -25 16 -1 0 0Z',['#479929','#257a31','#71b831'],'#cbe96d'));
add('balm', 'lemon balm|melissa', () =>
  at(25,39,-29,.98,blade(frill,'#65ac35',light)) +
  at(24,37,22,1.18,blade(frill,'#a7d745','#41813a')));
add('mint', 'peppermint|spearmint|chocolate mint|pepper mint|lemon mint|catnip|catmint', () =>
  pen('M22 45L28 13','#216b4e',3.5) +
  at(25,27,-53,.91,blade(jagged,'#2eaa70','#aff5ac')) +
  at(27,24,20,.76,blade(jagged,'#227b5e','#87edb4')) +
  at(24,37,59,.81,blade(jagged,'#3fb77a','#aff5ac')));
const lobed = 'M0 -4Q-14 1 -13 -8Q-18 -16 -8 -16Q-12 -26 -4 -25Q0 -33 5 -24Q15 -26 11 -15Q20 -12 13 -7Q15 0 0 -4Z';
add('cilantro', 'coriander|chinese parsley|culantro', () =>
  [-53,46,0].map((angle,i)=>at(25,30,angle,.87,
    p(lobed,[leaf,'#278036','#67bc36'][i],pine) +
    pen('M0 2L-8 -9M0 1L9 -10M0 3L0 -19',light,1.7))).join('') +
    pen('M23 45L26 28','#367727',3.4));
add('parsley', 'italian parsley|curly parsley|flat leaf parsley', () =>
  pen('M25 45L11 23M25 45L38 22M25 45L25 12',leaf,3) +
  [[13,23],[36,23],[25,14],[24,28]].map(([x,y],i)=>
    at(x,y,32*i,.72,p('M0 13Q-9 17 -9 9Q-18 9 -13 -2Q-18 -10 -8 -10Q-6 -19 2 -14Q11 -17 11 -7Q20 -3 12 5Q15 12 5 11Z',
      i===3?leaf:'#257339',pine) + pen('M0 6L-6 0M0 6L6 -2M0 4L-2 -8',lime,3))).join(''));
const fronds = () => [-40,0,40].map((a,i)=>at(25,37,a,i===1?1:.82,
  pen('M0 4V-32M0 -4L-10 -19M0 -8L10 -23M0 -15L-7 -27M0 -19L6 -30',i===1?pine:leaf,2.3) +
  pen('M-6 -14L-6 -22M-4 -9L-12 -13M5 -15L5 -23M4 -13L12 -17M-4 -22L-3 -29',lime,2))).join('');
add('dill', 'dillweed', () => pen('M23 46L26 26',leaf,3) + fronds());
add('fennel', 'florence fennel', () =>
  fronds() + p('M15 22Q26 31 35 21C35 28 49 33 36 45L15 45Q4 39 15 22Z','#ddec9b','#498339') +
  pen('M19 29Q14 39 20 42M25 29L26 42M32 29Q37 36 31 42','#fffde6',3.5));
const sprig = (angle,scale,rx,ry,fill,lit,stem) => at(23,44,angle,scale,
  pen('M0 0V-34',stem,3) +
  repeat(3,i=>[-1,1].map(side=>at(side*(rx+1),-9-i*9,side*54,1,
    oval(0,0,rx,ry,side>0 ? fill : lit,stem))).join('')) +
  oval(0,-35,rx,ry,lit,stem));
add('oregano', 'marjoram|greek oregano|mexican oregano', () =>
  sprig(-27,.86,5,7,'#578e38','#a4cb4e',pine) + sprig(26,1,5.6,7,'#689832','#93c94a',pine));
add('thyme', 'lemon thyme|creeping thyme|savory', () =>
  sprig(-27,.9,3.3,4.8,leaf,lime,'#5b6a32') + sprig(27,.84,3,5,leaf,lime,'#5b6a32') +
  sprig(2,1.05,3.2,5,'#3d8141','#7fb246','#415c28'));
add('rosemary', 'tarragon', () =>
  [-21,24].map((angle,i)=>at(23,45,angle,1,
    pen('M0 0V-36','#896139',3) +
    repeat(4,j=>at(0,-5-j*7,0,1,pen('M0 0L-8 -12M0 -1L7 -14',i?'#14705b':'#315b36',3.5))) +
    pen('M0 -8L-3 -18M0 -24L2 -38','#8ac173'))).join(''));
add('sage', 'salvia|common sage', () =>
  [-49,42,0].map((a,i)=>at(25,41,a,i===2?1:.8,
    p('M0 0C-9 -4 -14 -37 -1 -37C12 -37 9 -8 0 0Z',['#4d8560','#91ac7d','#689680'][i],'#245841') +
    pen('M0 4L-1 -31M0 -8L-5 -15M0 -17L4 -22','#d6e6b0'))).join(''));
add('purslane', 'portulaca', () =>
  pen('M18 45L31 10M23 28L10 18M20 37L41 27','#b34642',3.6) +
  [[10,16,-30],[19,12,-10],[31,10,20],[38,19,50],[14,31,-64],[30,31,44],[41,27,52]].map(([x,y,a],i)=>
    at(x,y,a,1,oval(0,0,5.4,8,i%2?'#98cb3a':'#5fa540',pine))).join(''));
add('lavender', 'english lavender|french lavender', () =>
  [-34,0,32].map((a,i)=>at(25,45,a,i===1?1:.86,
    pen('M0 0V-32M0 -4L-5 -14',leaf,2.6) +
    repeat(4,j=>oval(j%2?2:-2,-20-j*5,4.4,6,j%2?'#ad79ed':'#7244af','#623381')))).join(''));
add('lemongrass', 'lemon grass', () =>
  p('M20 46Q14 15 3 11Q14 10 21 28Q21 10 13 4Q23 7 25 25Q26 8 39 4Q31 12 30 28Q36 12 47 13Q36 23 30 46Z','#72b234',pine) +
  pen('M23 44L20 28M28 44L32 28','#ecf48c',3.2));

// Berries, flowers and a neutral seedling for unrecognized names
add('blueberry', 'blueberries|huckleberry', () =>
  p('M22 17Q13 16 11 4Q26 2 28 14Q31 4 42 6Q40 20 22 17Z',leaf,pine) +
  [[15,23],[34,24],[24,35]].map(([x,y])=>dot(x,y,11,'#45599c','#242f64') +
    dot(x-2,y-2,8,'#657ac0') + at(x,y,-22,1,p('M-5 -2H-1L2 -6L3 -2L6 0L2 2L0 6L-2 2L-6 2Z','#272c60')) +
    dot(x-5,y-6,2,'#b7d8ff')).join(''));
function berry(dark, mid, lit) {
  return calyx + [[17,19],[26,18],[34,19],[12,27],[21,26],[30,26],[38,27],[16,35],[25,34],[34,35],[21,41],[29,41]]
    .map(([x,y])=>dot(x,y,5.6,mid,dark)+dot(x-1.5,y-2,2,lit)).join('');
}
add('raspberry', 'raspberries|loganberry', () => berry('#981638','#dd254f','#ff8793'));
add('blackberry', 'blackberries|boysenberry|mulberry', () => berry('#281d3a','#4a325e','#af8aca'));
add('grape', 'grapevine|concord grape', () =>
  p('M22 18L25 4L30 4L26 16Q34 3 44 8Q42 20 27 19Z',leaf,pine) +
  [[12,21],[25,19],[38,21],[19,31],[31,31],[25,41]].map(([x,y])=>
    dot(x,y,7.2,'#7846a8','#452168')+dot(x-2,y-2,2.7,'#d797ed')).join(''));
function bloom(count, petal, rim, middle, center) {
  return repeat(count,i=>at(25,25,i*360/count,1,
    oval(0,-13,count>10?4.5:7,10,i%2?petal:rim,middle))) + dot(25,25,10,center,middle);
}
add('sunflower', 'sun flower', () =>
  bloom(13,'#ffda28','#ffac16','#a25a17','#6c381e') +
  repeat(6,i=>at(25,25,i*60,1,dot(0,6,1.7,'#c58622'))));
add('marigold', 'calendula|tagetes', () =>
  bloom(10,'#ff9314','#ffc12e','#bf570e','#f57716') + at(25,25,24,.62,at(-25,-25,0,1,
    bloom(8,'#ffb31c','#ffdf45','#e67213','#bf5410'))));
add('nasturtium', 'nasturtiums', () =>
  dot(18,28,16,'#65a83d',pine) +
  repeat(8,i=>at(18,28,i*45,1,pen('M0 0V-14','#c4df7a'))) +
  at(31,19,22,.74,at(-25,-25,0,1,bloom(5,'#ff6523','#ff9130','#d64614','#ffdf42'))));
add('chamomile', 'daisy|daisies|feverfew', () => bloom(11,'#fffdf3','#fff5dc','#998554','#ffc833'));
add('flower', 'zinnia|cosmos|pansy|pansies|viola|petunia|echinacea|rose|impatiens|coneflower|wildflower|edible flower|sweet pea|borage', () =>
  bloom(8,'#ec5d93','#fc92c1','#af325c','#ffba27'));
add('sprout', '', () =>
  pen('M25 44Q27 23 16 18M25 33L37 16',pine,3) +
  p('M23 27Q5 29 3 10Q23 10 23 27Z',leaf,pine) +
  p('M27 26Q26 5 47 5Q46 24 27 26Z',lime,pine) +
  pen('M21 24L10 16M29 22L40 12',light,2.5) + oval(25,44,13,3,'#96613d'));
