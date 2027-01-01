type Settings = Record<string,string>;

export function cartAppearance(d:Settings){
  const auto=!d.action||d.action==='Automatic';
  const overlay=auto?d.shop==='Editorial':d.action==='Overlay';
  const hidden=auto?['Minimal','Luxury'].includes(d.shop):d.action==='Details only';
  const iconOnly=d.cartMode==='Icon only';
  const align=d.cartAlign || (overlay?'Right':'Centre');
  const colour=(s:string,fallback:string)=>/^#[0-9a-f]{6}$/i.test(s)?s:fallback;
  const fill=colour(d.cartFill,overlay?'#ffffff':'var(--ink)');
  const text=colour(d.cartText,overlay||d.cartFinish==='Outline'?'#202024':'#ffffff');
  const outlined=d.cartFinish==='Outline';
  const size=d.cartSize==='Large'?50:d.cartSize==='Compact'?40:44;
  const shape=d.cartShape||'Automatic';
  const radius=shape==='Square'?0:shape==='Rounded'?10:shape==='Pill'||overlay||iconOnly?99:7;
  const label=d.cartLabel?.trim()||(overlay?'Add to bag':'Add to cart');
  const variant=d.variantLabel?.trim()||'Choose options';
  const full=!iconOnly&&(d.cartWidth==='Full'||(!overlay&&d.shop!=='Boutique'&&(!d.cartWidth||d.cartWidth==='Auto')));
  return {hidden,overlay,iconOnly,label,variant,full,align,
    vars:{
      '--buy-bg':outlined?'transparent':fill,'--buy-fg':text,
      '--buy-line':colour(d.cartBorder,outlined?text:'transparent'),
      '--buy-size':size+'px','--buy-radius':radius+'px',
      '--buy-shadow':d.cartFinish==='Raised'||(!d.cartFinish&&overlay)?'0 3px 13px #0003':'none',
      '--buy-font':d.cartSize==='Large'?'16px':d.cartSize==='Compact'||overlay?'13px':'14px'
    }
  };
}
