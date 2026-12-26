// Original HydroPip pocket illustrations. Share one set across the map.
function plantArt(type){
 const art=[
 ['#407a32','#8abc43','#c5dc68','#f0efa6'],
 ['#165b35','#2b883f','#6db743','#c6e986'],
 ['#613051','#a03552','#da6280','#ffcfb0'],
 ['#225b52','#21816b','#67bc82','#c7e98b'],
 ['#565e95','#7581be','#abb7e1','#e1efee']
 ][type]
 const [deep,mid,leaf,vein]=art
 let markup='<ellipse cx="25" cy="38" rx="17" ry="4" fill="#153920" opacity=".12"/>'
 if(type===3){
   for(let j=0;j<13;j++){
    let x=6+j*3,y=5+(j*7%14)
    markup+=`<path d="M${19+j} 44 Q${x+3} 25 ${x} ${y} Q${x+7} 22 ${22+j} 43Z" fill="${[deep,mid,leaf][j%3]}" stroke="${deep}" stroke-width=".65"/>`
   }
   markup+='<path d="M18 38c5 1 9 1 14 0l-2 6H20z" fill="#e1d79a"/>'
 }else{
  const path=type===0?'M0 2Q-10-4-8-11Q-12-15-8-18Q-8-23-4-22Q0-26 4-22Q10-23 9-17Q13-12 9-10Q11-4 0 2Z':type===2?'M0 3C-2-7-12-3-10-12Q-13-19-6-20Q0-26 6-20Q13-20 10-10Q11-2 0 3Z':'M0 1C-13-3-11-18 0-24C11-18 13-3 0 1Z'
  const rotations=type===1?[-60,45,122,217,-15,63,171]:type===2?[-78,67,-24,29,-132,121,0]:[3,61,120,180,240,300,35,125,215,305]
  rotations.forEach((a,i)=>{
    const k=i>=rotations.length-3 ? .61 : i>3 ? .79 : .96
    const color=i%3===0?mid:i%3===1?deep:leaf
    markup+=`<g transform="translate(25 25) rotate(${a}) scale(${k})"><path d="${path}" fill="${color}" stroke="${deep}" stroke-width="1.1"/><path d="M0 1Q-9-4-7-13Q-6-19 0-22Z" fill="${i%3===2?vein:leaf}" opacity=".58"/><path d="M0 2V-19M0-8l-5-6M0-11l5-5" stroke="${type===2?'#ffbeb4':vein}" stroke-width="${type===2?1.6:1}" stroke-linecap="round" fill="none" opacity=".86"/></g>`
  })
  markup+=`<ellipse cx="25" cy="25" rx="4.7" ry="3.4" fill="${leaf}" transform="rotate(-37 25 25)"/><path d="M21 28L29 22" stroke="${vein}" fill="none"/>`
 }
 return `<symbol viewBox="0 0 50 50" id="garden-crop-${type}">${markup}</symbol>`
}
export const symbols=[0,1,2,3,4].map(plantArt).join('');
