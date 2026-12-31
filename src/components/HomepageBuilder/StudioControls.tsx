import {looks,studioDefaults} from '../../config/designStudio';
import type {ThemeSettings} from '../../types/homepage';
import './studio.css';

const fields={
 hero:['Banner style','Standard','Wave','Cover','Frame','Split'],
 focus:['Image focus','Centre','Left','Right','Top'],
 categories:['Categories','Standard','Peg','Arch','Print','Circle'],
 cards:['Product cards','Standard','Soft','Line','Float'],
 type:['Headings','Standard','Book','Bold','Classic'],
 button:['Buttons','Standard','Pill','Round','Square'],
 space:['Spacing','Standard','Tight','Airy','Generous'],
 motion:['Movement','Standard','Lift','Drift','Zoom','Still'],
 edge:['Bottom edge','Standard','Wave','Angle','Arc']
};
type Style=Record<string,string>;
function Fields({values,keys,change,inherited=false}:{values:Style;keys:string[];change:(s:Style)=>void;inherited?:boolean}){
 return <div className="cs-fields">{keys.map(key=>{
  const [title,...options]=fields[key];
  return <label key={key}>{title}
    <select value={values[key]|| (inherited?'':'standard')} onChange={e=>{
      const next={...values};if(e.target.value)next[key]=e.target.value;else delete next[key];change(next);
    }}>
      {inherited&&<option value="">Use theme</option>}
      {options.map(v=><option key={v} value={v.toLowerCase()}>{v==='Peg'?'Clothesline':v}</option>)}
    </select>
  </label>;
 })}</div>
}
export function ThemeStudio({theme,update}:{theme:ThemeSettings;update:(u:Partial<ThemeSettings>)=>void}){
 const s=(theme as ThemeSettings & {studio?:Style}).studio||{};
 return <div className="cs-controls">
   <strong>Design studio</strong>
   <div className="cs-looks">{looks.map(({name},i)=><button type="button" key={name} onClick={()=>update(Object.assign({},theme,{studio:studioDefaults(i)}))}>
     <img src={'/templates/studio/look'+i+'.webp'} alt=""/>{name}</button>)}</div>
   <Fields values={s} keys={Object.keys(fields).filter(k=>k!=='edge')} change={studio=>update(Object.assign({},theme,{studio}))}/>
   <button type="button" className="cs-reset" onClick={()=>update(Object.assign({},theme,{studio:{}}))}>Clear design effects</button>
 </div>
}
export function BlockStudio({section,update}){
 const kind=section.type;
 const keys=kind==='banner'?['hero','focus','button']:kind==='category-showcase'?['categories']:['product-grid','featured-products','full-product-list'].includes(kind)?['cards']:['button'];
 const edit=studio=>update({settings:{...section.settings,studio}});
 return <details className="cs-controls"><summary>Design this section</summary>
 <Fields values={section.settings?.studio||{}} keys={[...keys,'type','space','edge','motion']} change={edit} inherited/>
 <button className="cs-reset" type="button" onClick={()=>edit({})}>Use theme defaults</button></details>
}
