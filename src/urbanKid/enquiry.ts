const inbox = 'business@urbankid.in';

export function mailDraft(message: string) {
  return 'mailto:'+inbox+'?subject=urbanKID%20business%20enquiry&body='+encodeURIComponent(message);
}

// The form is inside the approved theme document. Send via the parent origin.
export function bindEnquiry(doc: Document, preview: boolean) {
  for (const link of doc.querySelectorAll<HTMLAnchorElement>('a[href^="mailto:" i]')) {
    const old = link.getAttribute('href')!.slice(7).split('?')[0];
    if (link.textContent?.trim() === old) link.textContent = inbox;
    link.setAttribute('href',mailDraft(''));
  }
  const main = doc.querySelector('main');
  if (!main) return;
  const form = main.querySelector<HTMLFormElement>('form:has(textarea),form:has(input[type=email]),form:has(input[type=tel])');
  const notice = doc.createElement('p');
  notice.setAttribute('role','status');
  const draft = (message:string, text:string) => {
    const link=doc.createElement('a');
    link.href=mailDraft(message);
    link.textContent=inbox;
    link.target='_top';
    notice.replaceChildren(text+' ',link);
  };
  draft('', 'Send your details to urbanKID for a reply. We store submitted enquiries and use an email service to forward them to');
  if (!form) { main.append(notice); return; }
  form.append(notice);
  const trap=doc.createElement('input');
  trap.type='text';
  trap.hidden=true;
  trap.autocomplete='off';
  trap.name='company_website_check';
  form.append(trap);
  let pending=false, last='', requestId='';
  const describe=(button:Element|null)=>[button?.textContent,button?.id,button?.getAttribute('value'),
    button?.getAttribute('aria-label'),button?.getAttribute('data-action')].join(' ');
  async function submit() {
    if (pending || !form || !form.reportValidity()) return;
    const rows:string[]=[];
    for (const field of form.querySelectorAll<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>(
      'input,select,textarea')) {
      if (field.disabled || field.hidden || !field.value.trim() ||
        !['text','tel','email','number','url','date','textarea','select-one','select-multiple','radio','checkbox'].includes(field.type)) continue;
      if ((field.type==='radio'||field.type==='checkbox') && !(field as HTMLInputElement).checked) continue;
      const label=field.getAttribute('aria-label') || field.name || field.getAttribute('placeholder') || field.id || 'Details';
      rows.push(label+': '+field.value.trim());
    }
    const message=rows.join('\n');
    if (!message || message.length>5000) {notice.textContent='Please enter your details in up to 5,000 characters.';return;}
    if (preview || window.location.origin!=='https://www.urbankid.in') {
      notice.textContent='Preview only. No email sent. Recipient: '+inbox;
      return;
    }
    if (message!==last) { requestId=crypto.randomUUID(); last=message; }
    pending=true;
    notice.textContent='Sending your enquiry…';
    try {
      const result=await fetch('/api/homepage-config',{
        method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),
        body:JSON.stringify({action:'urbankid-business-enquiry',message,requestId,website:trap.value})
      });
      if (!result.ok || !(await result.json()).accepted) throw Error();
      notice.textContent='Thank you. Your enquiry has been accepted for sending to '+inbox+'.';
    } catch {
      draft(message,'Sending was not confirmed. Open your email app and press Send to contact');
    } finally { pending=false; }
  }
  function intercept(event:Event,button:Element|null) {
    if (/whats\s*app|wa\.me/i.test(describe(button)+' '+(button?.getAttribute('href')||''))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    void submit();
  }
  doc.addEventListener('submit',event=>{
    if(event.target===form)intercept(event,event.submitter);
  },true);
  doc.addEventListener('click',event=>{
    const button=(event.target as Element)?.closest('button,input[type=submit],a[href^="mailto:"]');
    if (!button || !form.contains(button) || notice.contains(button)) return;
    if (button.matches('button[type=submit],button:not([type]),input[type=submit],a[href^="mailto:"]') ||
        /e-?mail|send enquiry|submit enquiry/i.test(describe(button))) intercept(event,button);
  },true);
}
