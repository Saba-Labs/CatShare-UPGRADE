import { prepareEnquiry, quantities, ranges, topics } from '../../lib/urbanKidFields.mjs';

const inbox = 'business@urbankid.in';
export function mailDraft(message: string) {
  return 'mailto:'+inbox+'?subject=urbanKID%20business%20enquiry&body='+encodeURIComponent(message);
}

// Use only a WhatsApp destination already present in the approved package.
function whatsapp(doc:Document) {
  const sources = [
    ...Array.from(doc.querySelectorAll('a[href]'), a=>a.getAttribute('href') || ''),
    ...Array.from(doc.scripts, script=>script.textContent || '')
  ];
  for(const source of sources){
    const match=source.match(/https:\/\/(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?phone=)\+?(\d{8,15})(?!\d)/i);
    if(match)return 'https://wa.me/'+match[1];
  }
  return '';
}

const options = (items:string[])=>items.map(item=>'<option>'+item+'</option>').join('');
const illustration = `<svg viewBox="0 0 340 166" aria-hidden="true" fill="none" stroke="#713b50" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">
  <defs><pattern id="uk-bud" patternUnits="userSpaceOnUse" width="18" height="18"><path d="M8 6v5m0-2 3-2" stroke="#818e67" stroke-width="1.3"/><circle cx="8" cy="5" r="2" stroke="none" fill="#b94e70"/></pattern></defs>
  <path d="M3 9Q167 54 337 9" stroke-dasharray="4 4"/>
  <g transform="translate(36 16) rotate(-7 60 65)">
   <path d="M53 7a7 7 0 1 1 9 7v6l-44 22h88L62 20"/>
   <path id="uk-frock" d="M43 27q18 24 38 0l14 8-9 31q17 30 29 59-53 16-106 0 14-37 30-59l-10-31z" fill="#fffaf1"/>
   <use href="#uk-frock" fill="url(#uk-bud)"/><path d="M38 64h49v6H38z" fill="#e59bb0"/><path d="M50 47q11 7 24 0m-18 28-9 35m21-34 7 43" stroke="#dda1ad"/>
  </g>
  <g transform="translate(182 15) rotate(8 60 65)">
    <path d="M53 8a7 7 0 1 1 9 7v6l-44 22h88L62 21"/>
    <path d="M43 28q18 19 38 0l20 9 19 23-19 16-10-11v42q-15 3-18 20H51q-4-18-18-20V65L23 76 4 60l19-23z" fill="#f6c4cb"/>
    <path d="M39 31q21 25 46 0M9 55l20 16m65 0 21-16M34 101q15 2 21 20h14q5-18 21-20" stroke="#ad536a"/>
    <path d="M62 82c-24-14-7-25 0-14 7-11 24 0 0 14" fill="#fff6e7"/>
  </g>
  <path d="M167 76v16m-7-8h14m144-39v10m-5-5h10M23 94v11m-6-5h12" stroke="#b56c38"/>
</svg>`;

export function bindEnquiry(doc: Document, preview: boolean, css:string) {
  const main=doc.querySelector('main');
  if(!main || main.querySelector('.uk-enquiry'))return;
  const wa=whatsapp(doc);
  const live=!preview && window.location.origin==='https://www.urbankid.in';
  const style=doc.createElement('style');
  style.textContent=css;
  doc.head.append(style);
  const panel=doc.createElement('div');
  panel.className='uk-enquiry';
  // Only static labels and local constants enter this template. Buyer values stay in controls.
  panel.innerHTML=`<div class="uk-wrap">
    <div class="uk-side">
      <div class="uk-label">urbanKID · Erode, India</div>
      <h1>Business <em>enquiries</em></h1>
      <p>Looking to stock urbanKID or create a collection with your own label? Tell us about your store and the pieces you have in mind.</p>
      <div class="uk-art">${illustration}</div>
      <div class="uk-contact"><strong>Prefer email?</strong><a href="mailto:${inbox}" target="_top">${inbox}</a></div>
    </div>
    <form class="uk-form" novalidate>
      <h2>Tell us what you need</h2>
      <p class="uk-hint">Fields marked * are required.</p>
      <fieldset>
      <div class="uk-grid">
        <label>Your name *<input required autocomplete="name" name="name" maxlength="80"></label>
        <label>Store or company<input autocomplete="organization" name="business" maxlength="100"></label>
        <label>Email address *<input required type="email" autocomplete="email" name="email" maxlength="254"></label>
        <label>Phone number<input type="tel" autocomplete="tel" name="phone" maxlength="24" placeholder="+91"></label>
        <label>Enquiry type *<select required name="topic"><option value="">Choose a topic</option>${options(topics)}</select></label>
        <label>Delivery city or postcode<input name="city" maxlength="100"></label>
      </div>
      <fieldset class="uk-choices"><legend>Products of interest</legend>
        ${ranges.map(item=>`<label><input type="checkbox" name="products" value="${item}"><span>${item}</span></label>`).join('')}
      </fieldset>
      <label>Estimated pieces<select name="quantity">${options(quantities)}</select></label>
      <label>Message *<textarea required name="details" maxlength="1200" rows="3" placeholder="Tell us about sizes, fabrics, branding or delivery dates."></textarea></label>
      <input hidden name="company_website_check" autocomplete="off" tabindex="-1">
      <p class="uk-note">${live?'We store your enquiry and forward it by email to our team so we can reply.':'Preview only. You can try this form without sending an enquiry.'}</p>
      <div class="uk-actions"><button type="submit">${live?'Send enquiry':'Preview enquiry'} <span aria-hidden="true">→</span></button>
      ${wa?'<button type="button" class="uk-wa">WhatsApp ↗</button>':''}</div>
      </fieldset>
      <div class="uk-feedback" role="status" tabindex="-1"></div>
    </form>
  </div>`;
  // Retain the original editable page heading, including saved text edits.
  const title=main.querySelector('h1');
  if(title?.textContent?.trim()){
    const heading=panel.querySelector('h1')!;
    heading.replaceChildren(...Array.from(title.childNodes));
  }
  main.replaceChildren(panel);
  main.classList.add('uk-enquiry-page');
  const form=panel.querySelector('form')!;
  const fields=form.querySelector('fieldset')!;
  const status=panel.querySelector<HTMLElement>('.uk-feedback')!;
  const submit=form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  let last='', requestId='', pending=false;
  const feedback=(text:string,state:string)=>{
    status.dataset.state=state;
    status.textContent=text;
    status.focus();
  };
  const clearErrors=()=>{
    for(const el of form.querySelectorAll('.uk-error'))el.remove();
    for(const el of form.querySelectorAll('[aria-invalid]')){
      el.removeAttribute('aria-invalid');el.removeAttribute('aria-describedby');
    }
  };
  form.addEventListener('input',()=>{
    if(pending)return;
    status.replaceChildren();
    clearErrors();
  });
  async function send(viaWhatsApp:boolean){
    if(pending)return;
    clearErrors();
    const data=new FormData(form);
    const values={...Object.fromEntries(data),products:data.getAll('products')};
    const {errors,message}=prepareEnquiry(values);
    for(const [key,reason] of Object.entries(errors)){
      const input=form.querySelector<HTMLElement>('[name="'+key+'"]');
      if(!input)continue;
      const error=doc.createElement('small');
      error.className='uk-error';error.id='uk-error-'+key;error.textContent=String(reason);
      input.setAttribute('aria-describedby',error.id);input.setAttribute('aria-invalid','true');
      input.after(error);
    }
    const invalid=form.querySelector<HTMLElement>('[aria-invalid]');
    if(invalid){invalid.focus();return;}
    if(!live){
      feedback('Preview only · Nothing was sent.\n\n'+message,'preview');
      return;
    }
    if(viaWhatsApp && wa){
      window.open(wa+'?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');
      feedback('Press Send in WhatsApp to finish. No email was sent.','preview');
      return;
    }
    pending=true;fields.disabled=true;submit.textContent='Sending…';
    form.setAttribute('aria-busy','true');
    try{
      if(message!==last){requestId=crypto.randomUUID();last=message;}
      const response=await fetch('/api/homepage-config',{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(15000),
        body:JSON.stringify({action:'urbankid-business-enquiry',fields:values,requestId,website:data.get('company_website_check')})
      });
      if(response.status===429){
        feedback('Too many attempts. Please wait before trying again or email '+inbox+'.','error');
      }else if(response.ok && (await response.json()).accepted===true){
        fields.hidden=true;
        panel.querySelector<HTMLElement>('.uk-hint')!.hidden=true;
        feedback('Thank you. Your enquiry was accepted for sending. Our team will reply to the email address you provided.','success');
        const reset=doc.createElement('button');
        reset.type='button';reset.textContent='Start another enquiry';
        reset.onclick=()=>{
          last='';form.reset();fields.hidden=false;status.replaceChildren();
          panel.querySelector<HTMLElement>('.uk-hint')!.hidden=false;
          form.querySelector('input')!.focus();
        };
        status.append(reset);
      }else throw Error();
    }catch{
      feedback('We couldn’t confirm sending. Your details are still here. Retry or send the message through your email app. ','error');
      const link=doc.createElement('a');
      link.href=mailDraft(message);link.target='_top';link.textContent='Open email draft';
      status.append(link);
    }finally{
      pending=false;fields.disabled=false;submit.textContent='Send enquiry →';form.removeAttribute('aria-busy');
    }
  }
  form.addEventListener('submit',event=>{event.preventDefault();event.stopPropagation();void send(false)});
  form.querySelector('.uk-wa')?.addEventListener('click',()=>void send(true));
}
