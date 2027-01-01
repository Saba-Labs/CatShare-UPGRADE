import type { WebsiteSiteSettings } from '../../types/homepage';

export const storePages = {
  contact:'Contact us', delivery:'Shipping & delivery', returns:'Returns & exchanges',
  refund:'Refund policy', cancellations:'Order changes & cancellations',
  tracking:'Track your order', payments:'Payment information', help:'FAQs',
  terms:'Terms & conditions', privacy:'Privacy policy',
};
export type StorePage = keyof typeof storePages;
export const storeKinds = Object.keys(storePages) as StorePage[];
export const isStorePage = (kind:string):kind is StorePage => storeKinds.some(k=>k===kind);
const aliases:Record<StorePage,string[]> = {
  contact:['contact','contact details'], delivery:['shipping','shipping policy'],
  returns:['returns','return and exchange','return policy'], refund:['refunds'],
  cancellations:['cancellation policy'], tracking:['order tracking','track order'],
  payments:['payments'], help:['faq','frequently asked questions'],
  terms:['terms','terms of service'],privacy:['privacy'],
};
const normal=(s:string)=>s.toLowerCase().replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();
export function matchesPage(kind:StorePage,label:string) {
  return [storePages[kind],...aliases[kind]].some(s=>normal(s)===normal(label));
}

export function linkStorePage(site:WebsiteSiteSettings,kind:StorePage,title:string,slug:string,id:()=>string){
  const href='/'+slug;
  const columns=site.footerColumns || [];
  if(columns.some(c=>c.links.some(l=>l.href===href)))return site;
  let replaced=false;
  const next=columns.map(c=>({...c,links:c.links.map(link=>{
    if(!replaced && (!link.href || link.href==='#') && matchesPage(kind,link.label)){
      replaced=true;
      return {...link,href};
    }
    return link;
  })}));
  if(!replaced){
    const group=['terms','privacy','refund'].includes(kind)?'Legal':'Customer care';
    let column=next.find(c=>normal(c.title)===normal(group));
    if(!column){column={title:group,links:[]};next.push(column);}
    column.links.push({id:id(),label:title,href});
  }
  return {...site,footerColumns:next};
}

export function publicContact(site:WebsiteSiteSettings){
  return site.footerShowContact===false?'':[site.footerEmailText,site.footerPhoneText]
    .map(value=>value?.trim()).filter(Boolean).join(' · ');
}
export function storeCopy(kind:StorePage,site:WebsiteSiteSettings,support:string):string[][]{
  const name=site.websiteName?.trim();
  const store=name && name!=='My Store'?name:'our store';
  const reach=support.trim()?'Contact us at '+support.trim()+'.':'Use the contact details on our storefront.';
  const order=['Order support',reach+' Include your order number and a short description of what you need.'];
  const shipping=['Delivery estimates','Send us your delivery PIN code and the items you want to order for an estimate of dispatch time, transit time and shipping charges. Allow extra time during holidays or local disruptions.'];
  const returns=['Request a return or exchange','Tell us which item you would like to return, when it arrived and why. We will check eligibility, the request window and any collection costs with you before you send anything back.'];
  const tracking=['Following your parcel','If you have a dispatch message, open the tracking link or enter the shipment number on the courier’s website. The first update may take time to appear.'];
  const payment=['Payment options','Check the available payment methods and final amount for your order before paying. Ask us to confirm whether cash on delivery is available for your PIN code.'];
  const safety=['Protect your payment','Never share a PIN, password, card security code or one-time passcode with anyone claiming to arrange delivery or a refund.'];
  switch(kind){
    case 'contact':return [
      ['Get in touch',reach+' For product advice, include the product name and the option you are considering.'],
      ...(site.footerShowLocation!==false && site.footerLocationText?.trim()?[['Our location',site.footerLocationText.trim()]]:[]),
      ['Help with an order','Include your order number and the item name. For a delivery question, include the destination PIN code.'],
      ['Feedback and complaints','Describe what happened and the resolution you would like. If you have already contacted us, include your previous reference so we can follow up.']];
    case 'delivery':return [shipping,['Delivery address','Check your house number, street, landmark, PIN code and phone number before ordering. Contact us immediately if you spot an error. Changes may be limited after dispatch.'],tracking,['Late or missing delivery','If the estimated date has passed or tracking shows delivery but you have not received your parcel, contact us with the latest tracking update.'],order];
    case 'returns':return [returns,['Wrong, damaged or incomplete order','Keep the packaging and tell us what arrived. Photos of the item and parcel label can help us investigate.'],['Choosing a replacement','Tell us your preferred size, colour or style. We will check availability and any price difference before arranging an exchange.'],['Sending an item back','Confirm the return address or pickup arrangements with us first. Keep your courier receipt until the request is resolved.'],order];
    case 'refund':return [['Requesting a refund','For a cancelled order, returned item or duplicate payment, send us the order number, amount and payment date.'],['Refund method and timing','Ask us to confirm the approved amount, refund method and expected processing date. The time it takes for a credit to appear can vary by payment provider.'],['Missing credit','Check the statement for the original payment method. If the expected date has passed, contact us for a refund reference.'],safety,order];
    case 'cancellations':return [['Change or cancel an order','Contact us as soon as possible with your order number and the change requested. Please wait for confirmation before placing a replacement order.'],['After dispatch','Once the parcel is with the courier, changes may no longer be possible. Ask us about delivery or return options.'],['Prepaid orders','If your cancellation is confirmed, ask us for the refund amount and expected credit date.'],order];
    case 'tracking':return [tracking,['No tracking number yet?','Send us your order number so we can check whether your parcel has left our store.'],['Tracking has stopped','Include the courier name, shipment number and last update when contacting us about a delay.'],order];
    case 'payments':return [payment,['Payment deducted but no confirmation?','Check your payment status before trying again. Send us your payment reference, date and amount so we can check for a matching order.'],safety,order];
    case 'help':return [['How do I place an order?','Choose your items, select available options and review quantities in your cart. Follow the instructions to complete your order.'],['When will my order arrive?',shipping[1]],['How do I follow my order?',tracking[1]],['Can I exchange an item?',returns[1]],['How can I reach you?',reach]];
    case 'terms':return [['Shopping with '+store,'Review the product description, selected options, quantities, prices and delivery charges before submitting your order. Provide accurate contact and delivery information.'],['Availability and pricing','Availability can change while you shop. If an item is unavailable or a price needs correction, please confirm any proposed change with us before proceeding.'],['Delivery and returns','Review the delivery, cancellation, return and refund terms applicable to your purchase. Contact us before ordering if anything is unclear.'],['Use of this store','Use the store for genuine enquiries and purchases. Do not submit false orders, misuse another person’s details or interfere with the service.'],['Questions and complaints',reach+' These terms do not limit your statutory consumer rights.']];
    case 'privacy':return [['Information we use','When you shop with '+store+', we may receive your name, contact details, delivery address, items ordered, payment status and messages you send us.'],['Why we use it','We use these details to respond to enquiries, process orders, coordinate delivery, handle returns and keep transaction records.'],['Service providers','Store hosting, payment, messaging and delivery providers may process information needed to provide their services.'],['Browser storage','Your browser may store cart contents and preferences. Clearing browser data can remove those saved choices.'],['Keeping records','We keep information to fulfil orders, resolve disputes and meet record-keeping obligations. Contact us for details about retention.'],['Your choices','To ask about access, corrections, deletion or withdrawal of consent, contact us with your request. We may need to verify your identity. '+reach]];
  }
}
