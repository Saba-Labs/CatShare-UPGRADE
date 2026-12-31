export const looks = [
 {id:'petal-studio',name:'Petal',industry:'fashion',tagline:'Playful babywear',title:'Little everyday joys',sub:'Soft layers for first steps and sleepy afternoons.',heading:'Little favourites',story:'Made for movement',copy:'From the first stretch of the morning to one last cuddle, explore easy pieces for every little adventure.',palette:['#a33457','#ffeaee','#fffafa','#392039'],hero:'wave',categories:'peg',cards:'soft',type:'book',motion:'drift'},
 {id:'mode-studio',name:'Mode',industry:'fashion',tagline:'Bold fashion editorial',title:'In full colour',sub:'Sharp tailoring. A fresh palette. Find your signature piece.',heading:'The shortlist',story:'Wear it your way',copy:'Mix a statement colour with a familiar silhouette. Start with one piece and build your look around it.',palette:['#ac1425','#f5eeea','#ffffff','#171719'],hero:'cover',categories:'print',cards:'line',type:'bold',motion:'lift'},
 {id:'aurelia-studio',name:'Aurelia',industry:'jewellery',tagline:'Fine jewellery',title:'A quiet glow',sub:'Sculptural shapes and golden details to wear every day.',heading:'The jewellery box',story:'The finishing touch',copy:'Pair delicate layers with a sculptural hoop, or let one piece catch the light.',palette:['#765121','#f3ebdc','#fffcf5','#15342a'],hero:'frame',categories:'arch',cards:'float',type:'classic',motion:'zoom'}
] as const;
export function studioDefaults(i:number){
 const {hero,categories,cards,type,motion}=looks[i];
 return {shop:['Playful','Editorial','Luxury'][i],layout:['Gallery','Lookbook','Showcase'][i],desktop:i===2?'3':'4',mobile:'2',ratio:i===0?'Square':'Portrait',fit:'Cover',gap:i===1?'Compact':'Regular',hero,categories,cards,type,motion,space:'airy',focus:'right',button:i===0?'pill':i===1?'square':'round'};
}
