import type {ThemeSettings} from '../../types/homepage';
import {styles,layouts} from '../WebsiteBuilder/ShopDesign';

export default function ShopDesigner({theme,update,openShop}:{
 theme:ThemeSettings;update:(patch:Partial<ThemeSettings>)=>void;openShop?:()=>void
}){
 const s=theme.studio||{};
 const set=(patch:Record<string,string>)=>update({studio:{...s,...patch}});
 const options={
  layout:['Collection',...layouts], desktop:['Desktop columns','3','4','5'], mobile:['Mobile columns','1','2'],
  ratio:['Photo shape','Portrait','Square','Landscape'], fit:['Photo fit','Cover','Contain'],
  gap:['Spacing','Compact','Regular','Airy'], action:['Cart action','Automatic','Below','Overlay','Details only'],
  subtitle:['Subtitle','Show','Hide'], badge:['Sale badge','Percent','Sale','Hide'], hearts:['Wishlist','Show','Hide']
 };
 return <section className="cs-controls">
   <strong>Shop design</strong>
   <p style={{fontSize:12,margin:'5px 0 10px'}}>Choose a look for all collections and product cards.</p>
   {openShop&&<button type="button" className="cs-reset" style={{display:'block',fontWeight:700,margin:'0 0 10px'}} onClick={openShop}>Preview collection</button>}
   <div className="cs-style-grid">{styles.map((name,i)=>
    <button key={name} type="button" aria-pressed={name===s.shop} onClick={()=>set({shop:name,layout:layouts[i%6],desktop:i===2||i===4?'3':'4',mobile:'2',ratio:[2,5,6,7].includes(i)?'Square':'Portrait',fit:i===7?'Contain':'Cover',gap:i===1?'Compact':i===4?'Airy':'Regular',action:'Automatic'})}>
      <svg width="100%" height="62" viewBox="0 0 86 62" aria-hidden="true">
        {[0,1].map(j=><g key={j} transform={'translate('+(4+j*41)+' 2)'}>
          <rect width="36" height={i===5?57:i===1?46:39} rx={[2,4,2,0,0,9,2,1][i]} fill={['#d7e9ea','#f5dccd','#ffebcc','#eee','#ebe3dc','#d3f2df','#e0e5ff','#d9e4eb'][i]}/>
          <path d="M12 8L5 13 8 19 11 17 10 31H26L25 17 28 19 31 13 24 8Q18 14 12 8" fill={j?'#fff':'#fff9ee'}/>
          <path stroke="#566473" strokeWidth="1.8" d={i===2||i===4?'M6 43h24M12 48h12':'M1 43h22M1 48h12'}/>
          {![3,4].includes(i)&&<rect x={i===1?17:i===2?9:0} y={i===1?36:52} width={i===2||i===1?18:36} height="5" rx="2" fill={i===1?'white':'#385471'}/>}
        </g>)}
      </svg>{name}
    </button>)}</div>
   {s.shop&&<><div className="cs-fields">{Object.entries(options).map(([key,[label,...values]])=>
    <label key={key}>{label}<select value={s[key]||values[0]} onChange={e=>set({[key]:e.target.value})}>
      {values.map(x=><option key={x}>{x}</option>)}</select></label>)}</div>
    <button type="button" className="cs-reset" onClick={()=>set({shop:''})}>Restore section card styles</button></>}

 </section>
}
