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

export const introductions:Record<StorePage,string>={
  contact:'Have a product in mind or a question about your order? Here’s how to reach the right person and what to include.',
  delivery:'Planning for a special date? Check serviceability, dispatch and transit time before placing your order.',
  tracking:'Find your shipment number, understand courier updates and get help with a delayed parcel.',
  returns:'From choosing another size to reporting a damaged parcel, here’s how to get started.',
  refund:'Follow a refund from your first request to the credit on your statement.',
  cancellations:'Need to correct an address, change an item or cancel? The next step depends on whether your parcel has shipped.',
  payments:'Check payment options, resolve an incomplete payment and keep your transaction details safe.',
  help:'Find an answer about products, payments, deliveries or returns.',
  privacy:'Learn what information you share when you shop, how it is used and how to make a privacy request.',
  terms:'A guide to ordering from this store, from checking product details to resolving an issue with your purchase.',
};

const extra:Record<StorePage,string[][]>={
  contact:[
    ['Before you buy','Share the product link or a screenshot and the size, colour or quantity you need. If you are buying a gift for a particular date, include the delivery PIN code and date.'],
    ['Payment enquiries','Send the payment date, amount and transaction reference. Mask personal information in screenshots and never include a card security code, PIN or one-time password.'],
    ['Returns and exchanges','Tell us when you received the item, which option you ordered and whether you prefer an exchange or refund. Please confirm the return address before posting anything.'],
  ],
  delivery:[
    ['Dispatch and transit','Dispatch is the time it takes to prepare your parcel and hand it to a courier. Transit starts after collection. For a time-sensitive order, check both estimates before paying.'],
    ['Missed a delivery?','Check the latest courier update for a reattempt or collection instructions. If the parcel is marked for return, contact us before placing the same order again.'],
    ['More than one parcel','If your order has multiple tracking numbers, check each one separately. Compare the contents against the packing slips before reporting a missing item.'],
  ],
  tracking:[
    ['Order number or tracking number?','Your order number identifies your purchase with us. The tracking number, sometimes called an AWB, identifies a parcel with the courier. One order may have several AWBs.'],
    ['What the updates mean','A label created message means shipment details are registered. In transit means the courier is moving your parcel. Out for delivery means a local delivery attempt is planned.'],
    ['Marked delivered but missing','Check with anyone who accepts deliveries at your address, including reception or building security. Send us the delivery timestamp and shipment number if you still cannot locate it.'],
  ],
  returns:[
    ['Check the item before sending it back','Keep the tags, packaging, accessories and any bundled items together while we review your request. Tell us if the item was used before you discovered a fault.'],
    ['Returning part of a set','For a promotional bundle or multi-pack, list the pieces affected. Check whether the full set needs to come back and how a partial return would affect the offer.'],
  ],
  refund:[
    ['How to check the amount','Compare the approved refund with the amount actually paid after discounts. For a partial return, request a breakdown of how the offer, shipping charges and any adjustments were applied.'],
    ['A pending payment','A pending transaction can look like a second charge. Check the final status of each payment in your bank or payment app and share the references for any completed duplicates.'],
  ],
  cancellations:[
    ['Correcting delivery details','Send the updated address, PIN code and contact number together. A different delivery area may change the shipping estimate or charges. Ask for the updated total before confirming.'],
    ['Changing a single item','For a multi-item order, specify the line to change and the quantity to keep. Include the new option and ask us to confirm stock and the revised total.'],
  ],
  payments:[
    ['Checking the amount','Review quantities, discounts, shipping and the final payable total. If the amount on a payment request differs from your order total, confirm the difference with us before paying.'],
    ['Keeping a payment record','Save the transaction reference alongside your order number. If your bank shows two completed debits for one purchase, share both references so we can match the payments.'],
  ],
  help:[
    ['Can I change the size after ordering?','Send your order number, item name and preferred size as soon as possible. We can check stock and whether packing or dispatch has already started.'],
    ['What if I paid but received no confirmation?','Check whether the payment is pending or complete before retrying. Send the date, amount and payment reference so we can look for the order.'],
    ['What if an item is missing or damaged?','Keep the packaging, check whether another parcel is on the way and tell us which item was affected. A photo of the parcel or item can help.'],
    ['Where can I check a refund?','Check your original payment statement and the refund date confirmed for your request. Contact us with your order number if the credit is overdue.'],
  ],
  terms:[
    ['Choosing a product','Check measurements, material, pack contents and the selected option. Lighting and screen settings can affect how colours appear. Ask us about any detail important to your purchase.'],
    ['Order changes','Include the order number when requesting an amendment or cancellation. A request may arrive after dispatch, so wait for a response before submitting a second order.'],
    ['Offers and discounts','Check the qualifying items, minimum spend and validity period shown with an offer. Review the discount applied to your basket before confirming payment.'],
  ],
  privacy:[
    ['Delivery to someone else','If you send a gift, provide only the recipient details needed for delivery. Make sure you have permission to share the recipient’s address and phone number.'],
    ['Messages and preferences','When asking to stop promotional messages, identify the contact address or number involved. Updates about existing purchases may still be needed to complete delivery or resolve an enquiry.'],
    ['Making a request','Tell us which information or order your request concerns and what you would like us to do. Avoid sending passwords, payment credentials or identity documents in your initial message.'],
  ],
};

export function detailedCopy(kind:StorePage,rows:string[][]){
  const before=kind==='contact'?1:kind==='help'?rows.length-1:kind==='privacy'?rows.length-1:1;
  return [...rows.slice(0,before),...extra[kind],...rows.slice(before)];
}
