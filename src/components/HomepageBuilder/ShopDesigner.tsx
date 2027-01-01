import type {ThemeSettings} from '../../types/homepage';
import {cartAppearance} from '../WebsiteBuilder/cartAppearance';
import {CartContent,styles,layouts} from '../WebsiteBuilder/ShopDesign';

export default function ShopDesigner({theme,update,openShop}:{
 theme:ThemeSettings;update:(patch:Partial<ThemeSettings>)=>void;openShop?:()=>void
}){
 const s=theme.studio||{};
 const set=(patch:Record<string,string>)=>update({studio:{...s,...patch}});
 const options={
  layout:['Collection',...layouts], desktop:['Desktop columns','3','4','5'], mobile:['Mobile columns','1','2'],
  ratio:['Photo shape','Portrait','Square','Landscape'], fit:['Photo fit','Cover','Contain'],
  gap:['Spacing','Compact','Regular','Airy'],
  subtitle:['Subtitle','Show','Hide'], badge:['Sale badge','Percent','Sale','Hide'], hearts:['Wishlist','Show','Hide']
 };
 return <section className="cs-controls">
   <strong>Shop design</strong>
   <p style={{fontSize:12,margin:'5px 0 10px'}}>Choose a look for all collections and product cards.</p>
   {openShop&&<button type="button" className="cs-reset" style={{display:'block',fontWeight:700,margin:'0 0 10px'}} onClick={openShop}>Preview collection</button>}
   <div className="cs-style-grid">{styles.map((name,i)=>
    <button key={name} type="button" aria-pressed={name===s.shop} onClick={()=>set({shop:name,layout:layouts[i%6],desktop:i===2||i===4?'3':'4',mobile:'2',ratio:[2,5,6,7].includes(i)?'Square':'Portrait',fit:i===7?'Contain':'Cover',gap:i===1?'Compact':i===4?'Airy':'Regular',action:s.action||'Automatic'})}>
      <svg width="100%" height="62" viewBox="0 0 86 62" aria-hidden="true">
        {[0,1].map(j=><g key={j} transform={'translate('+(4+j*41)+' 2)'}>
          <rect width="36" height={i===5?57:i===1?46:39} rx={[2,4,2,0,0,9,2,1][i]} fill={['#d7e9ea','#f5dccd','#ffebcc','#eee','#ebe3dc','#d3f2df','#e0e5ff','#d9e4eb'][i]}/>
          <path d="M12 8L5 13 8 19 11 17 10 31H26L25 17 28 19 31 13 24 8Q18 14 12 8" fill={j?'#fff':'#fff9ee'}/>
          <path stroke="#566473" strokeWidth="1.8" d={i===2||i===4?'M6 43h24M12 48h12':'M1 43h22M1 48h12'}/>
          {![3,4].includes(i)&&<rect x={i===1?17:i===2?9:0} y={i===1?36:52} width={i===2||i===1?18:36} height="5" rx="2" fill={i===1?'white':'#385471'}/>}
        </g>)}
      </svg>{name}
    </button>)}</div>
   {s.shop&&<><CartControls settings={s} set={set} primary={theme.primaryColor}/><div className="cs-fields">{Object.entries(options).map(([key,[label,...values]])=>
    <label key={key}>{label}<select value={s[key]||values[0]} onChange={e=>set({[key]:e.target.value})}>
      {values.map(x=><option key={x}>{x}</option>)}</select></label>)}</div>
    <button type="button" className="cs-reset" onClick={()=>set({shop:''})}>Restore section card styles</button></>}

 </section>
}

function CartControls({settings:s,set,primary}:{settings:Record<string,string>;set:(patch:Record<string,string>)=>void;primary?:string}){
 const buy=cartAppearance(s);
 const select=(key:string,name:string,values:string[],fallback=values[0])=>
   <label>{name}<select value={s[key]||fallback} onChange={e=>set({[key]:e.target.value})}>
     {values.map(v=><option key={v}>{v}</option>)}</select></label>;
 const input=(key:string,name:string,placeholder:string)=>
   <label>{name}<input type="text" maxLength={24} value={s[key]||''} placeholder={placeholder} onChange={e=>set({[key]:e.target.value})}/></label>;
 const color=(key:string,name:string,fallback:string)=>
   <label>{name}<input type="color" value={s[key]||fallback} onChange={e=>set({[key]:e.target.value})}/></label>;
 const ink=primary||'#862849';
 const reset=()=>set(Object.fromEntries(Object.keys(s).filter(k=>k.startsWith('cart')||k==='variantLabel'||k==='action').map(k=>[k,''])));
 return <details className="cs-buy">
   <summary>Add to cart</summary>
   <div className="cs-fields">
     {select('action','Position',['Automatic','Below','Overlay','Details only'])}
     {buy.hidden?<p>Select Below or Overlay to show a button.</p>:<>
       <div className="cs-buy-demo" style={{justifyContent:buy.align==='Left'?'flex-start':buy.align==='Right'?'flex-end':'center'}}>
        <div className="cs-buy-sample" data-icon={buy.iconOnly} style={{...buy.vars,'--ink':ink,width:buy.full?'100%':undefined} as React.CSSProperties}>
         <CartContent design={s} label={buy.label}/>
        </div>
       </div>
       {select('cartMode','Display',['Text','Icon + text','Icon only'])}
       {s.cartMode&&s.cartMode!=='Text'&&select('cartIcon','Icon',['Cart','Bag','Plus'])}
       {s.cartMode==='Icon + text'&&select('cartSide','Icon position',['Before','After'])}
       {input('cartLabel','Button label',buy.overlay?'Add to bag':'Add to cart')}
       {input('variantLabel','With variants','Choose options')}
       {select('cartAlign','Alignment',['Left','Centre','Right'],buy.align)}
       {!buy.iconOnly&&select('cartWidth','Width',['Auto','Fit','Full'])}
       {select('cartSize','Size',['Regular','Compact','Large'])}
       {select('cartShape','Corners',['Automatic','Square','Rounded','Pill'])}
       {select('cartFinish','Style',['Solid','Outline','Raised'],buy.overlay?'Raised':'Solid')}
       {s.cartFinish!=='Outline'&&color('cartFill','Background',buy.overlay?'#ffffff':ink)}
       {color('cartText','Text and icon',buy.vars['--buy-fg'])}
       {color('cartBorder','Border',buy.vars['--buy-fg'])}
     </>}
   </div>
   <button type="button" className="cs-reset" onClick={reset}>Reset cart button</button>
 </details>
}
