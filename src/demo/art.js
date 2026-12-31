// Self-contained sample artwork. No stock image requests or private brand files.
const shapes=[
  '<path fill="currentColor" d="M72 31 31 53 11 96l32 16 12-21v88h90V91l12 21 32-16-20-43-41-22Q100 66 72 31"/><path d="M68 33q32 46 64 0M55 168h90" fill="none" stroke="#0002" stroke-width="4"/>',
  '<path d="M70 79V52a30 30 0 0 1 60 0v27" stroke="currentColor" fill="none" stroke-width="10"/><path d="M37 62h126l-6 119H43Z" fill="currentColor"/><path d="M42 74h116" stroke="#0002" stroke-width="3"/>',
  '<rect x="120" y="74" width="59" height="67" rx="27" fill="none" stroke="currentColor" stroke-width="15"/><path d="M33 62h110v72q0 34-35 34H68q-35 0-35-34Z" fill="currentColor"/><ellipse cx="88" cy="62" rx="55" ry="9" fill="#46332b" stroke="currentColor" stroke-width="6"/>',
  '<rect x="42" y="23" width="116" height="158" rx="8" fill="#fff" stroke="currentColor" stroke-width="4"/><rect x="39" y="20" width="118" height="156" rx="7" fill="currentColor"/><path d="M52 21v154M139 20v156" stroke="#0003" stroke-width="4"/>'
];
const colors=['#58859d','#ca865a','#688f88','#ac6774','#638975','#736894','#d07662','#415576'];
export function art(i=0){
  const color=colors[i%8];
  return '<svg viewBox="0 0 200 200" style="color:'+color+';background:'+color+'22" aria-hidden="true"><g transform="translate(15 14) scale(.85)">'+shapes[i%4]+'<g transform="translate('+(i%4===2?88:100)+' 110)" fill="#ffefcc"><circle r="16"/><path d="M-22 3q16-8 44 0v19h-44" fill="currentColor"/><path d="M-17 8h34m-26 6h18" stroke="#ffefcc" stroke-width="2"/></g></g></svg>';
}
