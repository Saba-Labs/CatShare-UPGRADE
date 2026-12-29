import { useEffect,useState } from 'react';
import type { Tile } from './hangers';

const clips=['jablas','frocks','sets','swaddles','towels','nappies'];
export function Hangers({tiles,host,select}:{tiles:Tile[];host:HTMLElement;select:(name:string)=>void}){
  const [width,resize]=useState(host.ownerDocument.documentElement.clientWidth);
  useEffect(()=>{
    const win=host.ownerDocument.defaultView;
    const sync=()=>resize(host.ownerDocument.documentElement.clientWidth);
    sync();win?.addEventListener('resize',sync);
    return ()=>win?.removeEventListener('resize',sync);
  },[host]);
  const columns=width>=1060?6:width>=550?3:2;
  return <>
    <style>{`
      .bs-rail .clothesline{display:flex;justify-content:center;flex-wrap:nowrap;gap:var(--space);--space:clamp(15px,1.6vw,26px)}
      .bs-rail .clothesline+.clothesline{margin-top:12px}
      .bs-rail .clothesline:before,.bs-rail .clothesline:after{display:none}
      .bs-rail button.snap{background:none;border:none;text-align:center;color:inherit;cursor:pointer;flex:none;padding-inline:0}
      .bs-rail .snap:focus-visible{outline:2px solid var(--rose);outline-offset:4px}
      .bs-rail .print-frame{display:grid;place-items:center;background:#fcebed;color:#994560;font:500 32px Fraunces,serif}
      .bs-rail .print-frame img{min-height:0;min-width:0}
      .bs-rail .print h3{font-family:Fraunces,serif;font-weight:500;overflow-wrap:anywhere}
      .bs-rail .section-title{margin:0;text-align:center}
    `}</style>
    <h2 className="section-title">Shop by Category</h2>
    {Array.from({length:Math.ceil(tiles.length/columns)},(_,row)=>{
      const group=tiles.slice(row*columns,(row+1)*columns);
      return <div key={row} className="clothesline">{group.map(({label,imageUrl},i)=>{
        const pos=(i+.5-group.length/2)/columns;
        return <button type="button" key={label} className={'snap revealed snap-'+clips[(row*columns+i)%6]}
          style={{width:'min(190px,calc((100% - '+(columns-1)+' * var(--space)) / '+columns+'))',
            ['--drop' as string]:Math.round(23-68*pos*pos)+'px',['--i' as string]:i}}
          onClick={()=>select(label)}>
          <div className="print"><div className="print-frame">{imageUrl?
            <img src={imageUrl} alt="" loading="lazy" onError={e=>{e.currentTarget.hidden=true;e.currentTarget.nextElementSibling?.removeAttribute('hidden')}}/>:null}
            <span aria-hidden="true" hidden={!!imageUrl}>{label.slice(0,1)}</span>
          </div><h3>{label}</h3></div>
        </button>
      })}</div>
    })}
  </>
}
