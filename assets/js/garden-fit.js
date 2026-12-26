// The distances in Profile are conservative minima, not a tower radius.
// Never infer extra clearance on the opposite side or on adjacent towers.
export function measuredView(view,sizes={}){
  // Missing dimensions can be measured at the tower without editing the grow profile.
  const profile={...view.profile};
  for(const k of ['levelSpacingInches','potSpacingInches','towerSpacingInches']){
    if(!(profile[k]>0)&&sizes[k]>0)profile[k]=sizes[k];
  }
  const inventory=view.inventory.map(s=>s.spacing>0?s:{...s,spacing:sizes[s.seedId]});
  const packets=new Map(inventory.map(s=>[s.seedId,s.spacing]));
  const existing=view.existing.map(c=>c.spacing>0?c:{...c,spacing:packets.get(c.sourceSeedId)||sizes[c.id]});
  return {...view,profile,inventory,existing};
}
export function gardenBoard(view,tower,remove=[],add=[]) {
  const {shape,profile}=view;
  const size=shape.levels*shape.pots, start=(tower-1)*size;
  const indices=Array.from({length:size},(_,n)=>start+n);
  const level=i=>Math.floor(i/shape.pots)%shape.levels+1;
  const face=i=>String.fromCharCode(65+i%shape.pots);
  const label=i=>level(i)+face(i);
  const here=i=>i>=start&&i<start+size;
  const seeds=new Map(view.inventory.map(s=>[s.seedId,s]));
  const growing=new Map(view.existing.flatMap(c=>c.positions.map(i=>[i,c])));
  const reserved=new Map((view.plan?.slots||[]).filter(s=>['plant_now','plant_later'].includes(s.status))
    .map(s=>[s.index,{...s,spacing:s.spacing||seeds.get(s.seedId)?.spacing}]));
  const fixed=new Map([...reserved,...growing].filter(([i])=>!remove.includes(i)));
  const filled=new Map(fixed);
  for(const {index,seedId} of add)filled.set(index,seeds.get(seedId));
  const up=Number(profile.levelSpacingInches),across=Number(profile.potSpacingInches),between=Number(profile.towerSpacingInches);
  function missing() {
    if(view.unmapped.length)return 'Locate the unmapped plants in My tower map first.';
    if((shape.levels>1&&!(up>0))||(shape.pots>1&&!(across>0)))
      return 'Add level and pot spacing in Profile to fit seeds by size.';
    if([...fixed.keys()].some(i=>!here(i))&&!(between>0))return 'Add the distance between towers in Profile.';
    for(const crop of filled.values())if(!(crop?.spacing>0))return `Add mature spacing for ${crop?.crop||'this crop'} before fitting seeds.`;
    return '';
  }
  function conflict(i,spacing=0) {
    for(const [j,c] of filled){
      if(j===i)continue;
      const need=Math.max(spacing||0,c.spacing||0);
      if(!need)continue;
      if(!here(j)){
        if(between>0&&between<need)return j;
      }else if((level(i)===level(j)||Math.abs(level(i)-level(j))*up<need)&&
               (face(i)===face(j)||across<need))return j;
    }
  }
  return {indices,level,face,label,here,seeds,growing,reserved,fixed,filled,missing,conflict,up,across};
}

// Fit the widest varieties first. Prefer the requested side and growth habit,
// then spread plants along each face. A user-placed pot is never moved.
export function fitMix(view,tower,remove,add,requests,brightFace='') {
  const board=gardenBoard(view,tower,remove,add);
  const {seeds,indices,filled,conflict,level,face}=board;
  const error=board.missing();
  if(error)return {error};
  const choices=requests.map(r=>({...r,seed:seeds.get(r.seedId)}));
  for(const {seed,quantity} of choices){
    if(!(seed?.packsOnHand>0))return {error:'Select a packet you have on hand.'};
    if(!(seed.spacing>0))return {error:`Add ${seed.crop} spacing in Seed Vault to use automatic placement.`};
    if(!Number.isInteger(quantity)||quantity<1||quantity>indices.length)return {error:`Choose 1 to ${indices.length} plants per variety.`};
  }
  const placements=[],unplaced=[];
  for(const {seed,quantity,habit,light} of choices.sort((a,b)=>b.seed.spacing-a.seed.spacing)){
    const rank=i=>{
      const height=level(i), levels=view.shape.levels;
      let score=habit==='upright'?height:habit==='spreading'||habit==='trailing'?levels+1-height:0;
      if(brightFace&&light==='bright'&&face(i)===brightFace)score+=levels+1;
      if(brightFace&&light==='gentle'&&face(i)===brightFace)score-=levels+1;
      for(const j of filled.keys())if(board.here(j)&&face(i)===face(j)&&Math.abs(height-level(j))<=2)score-=1;
      return score;
    };
    for(let n=0;n<quantity;n++){
      let best,score=-Infinity;
      for(const i of indices){
        if(filled.has(i)||conflict(i,seed.spacing)!==undefined)continue;
        const s=rank(i);
        if(s>score){score=s;best=i;}
      }
      if(best===undefined){unplaced.push({seed,quantity:quantity-n});break;}
      filled.set(best,seed);
      placements.push({index:best,seedId:seed.seedId});
    }
  }
  return {placements,unplaced};
}
