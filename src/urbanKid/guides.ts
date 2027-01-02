// Public reading material shared by the initial document and the Blush footer.
type Guide = { answers: [string,string][]; related: string[] };
const factory = 'babywear-manufacturer-india';
const sizes = 'parent-guides/baby-clothes-size-guide';
const fabrics = 'parent-guides/cotton-muslin-vs-jersey';
const newborn = 'parent-guides/newborn-clothes-checklist-india';
const care = 'parent-guides/washing-cotton-muslin';
const shop = 'collections/all';

const guides = new Map<string, Guide>([
  ['', {answers:[
    ['Where should I start for a newborn?', 'Start with easy changes. A front-opening cotton jabla saves you from pulling a top over your baby’s head. For a gift, check the size guide and ask which sizes the family already has.'],
    ['Who makes urbanKID kidswear?', 'Venus Garments makes urbanKID clothing in Erode, Tamil Nadu. Parents can explore babywear and frocks, while retailers can ask about wholesale orders and custom branding.'],
  ], related:['muslin',shop,newborn,factory,'resellers','our-story','parent-guides']}],
  ['muslin', {answers:[
    ['What is cotton muslin?', 'Muslin describes a woven fabric. Cotton describes the fibre. A light cotton muslin has a more open weave than a tightly woven cotton shirt. Check the number of layers as well as the fibre when comparing two pieces.'],
    ['How do I choose a muslin jabla?', 'Look at the opening, the seams around the arms and the finished chest measurement. Woven muslin usually stretches less than jersey, so compare the width with a top that already fits.'],
  ], related:[fabrics,care,sizes,shop,factory]}],
  [factory, {answers:[
    ['Where is urbanKID clothing manufactured?', 'Venus Garments makes urbanKID babywear and kidswear in Erode, Tamil Nadu, India. For a sourcing enquiry, specify whether you need newborn jablas, cotton muslin pieces, frocks or a mix of styles.'],
    ['Can I order kidswear with my own branding?', 'Ask about custom branding when requesting a quote. Describe your label, packaging and preferred fabric, and include a size breakdown. Confirm sample availability and artwork requirements before finalising the order.'],
    ['What is the minimum order quantity?', 'Request minimums by style, colour and size. Include your delivery city and target date so the team can confirm quantities, pricing and lead time for your order.'],
  ], related:['business-enquiry','resellers','muslin','our-story']}],
  ['resellers', {answers:[
    ['How do I plan a wholesale kidswear order?', 'List the ages your customers shop for and the sizes you sell most often. Separate newborn cotton essentials from occasion dresses so you can compare quantities and prices by style.'],
    ['What should I check before placing a repeat order?', 'Keep the style reference, colour and size split from your previous order. Ask which pieces can be replenished and confirm current prices and dispatch dates.'],
  ], related:['business-enquiry',factory,shop]}],
  ['business-enquiry', {answers:[
    ['What should I include in a bulk order enquiry?', 'Send a style reference, fabric preference, quantity per size, delivery postcode and required date. Mention whether you want urbanKID products or custom branding.'],
    ['What does a sample enquiry look like?', '“I run a children’s store in Chennai and am interested in cotton muslin jablas. Could you share the available sizes, minimum order by colour, wholesale prices and dispatch time?”'],
  ], related:[factory,'resellers','muslin']}],
  ['our-story', {answers:[
    ['What does urbanKID make?', 'Our range covers newborn clothing through kidswear for children up to ten. Venus Garments in Erode makes the collection, including cotton babywear and dresses.'],
  ], related:[factory,'muslin','resellers',shop]}],
  ['parent-guides', {answers:[
    ['Which guide should I read first?', 'Preparing for a newborn? Start with the checklist. If you already have a favourite outfit, use it for the size comparison, then compare how woven muslin and knitted jersey fit and wash.'],
  ], related:[newborn,sizes,fabrics,care]}],
  [sizes, {answers:[
    ['How can I compare two baby clothing sizes?', 'Lay a well-fitting top flat without stretching it. Measure across the chest from underarm to underarm and from the shoulder to the hem. Compare those measurements with the same points on the new garment.'],
    ['Is chest width the same as chest circumference?', 'No. A top measuring 24 cm across the front is roughly 48 cm around. Check whether the chart gives flat garment measurements or body measurements before choosing.'],
  ], related:[fabrics,newborn,shop]}],
  [fabrics, {answers:[
    ['Can muslin and jersey both be cotton?', 'Yes. Muslin is woven with crossing threads. Jersey is knitted from loops, which usually gives it more stretch. Two cotton tops in the same size can therefore feel quite different.'],
    ['Which fabric works for a pull-on top?', 'Jersey typically stretches as it goes over the head. For woven muslin, look for a wider opening or front fastenings and check the garment width.'],
  ], related:['muslin',sizes,care]}],
  [newborn, {answers:[
    ['How many newborn outfits should I buy?', 'Count changes between laundry days and allow for drying time. For example, two changes a day with washing every second day means four outfits in rotation, plus spares while those dry.'],
    ['What should I put on the checklist?', 'Start with easy-opening jablas or tops, bottoms and soft cloths for everyday clean-ups. Check what you already have in each size before buying more of the smallest size.'],
  ], related:[sizes,'muslin',care,shop]}],
  [care, {answers:[
    ['How should I wash cotton muslin?', 'Check the care label for temperature and drying instructions. Separate dark colours and keep open-weave pieces away from exposed hooks and zips that can catch threads.'],
    ['How do I keep muslin in shape?', 'Gently reshape the damp garment along the seams and dry as directed on the label. Smooth the edges without stretching the cloth or twisting it tightly.'],
  ], related:['muslin',fabrics,shop]}],
]);

export function readingGuide(path:string, published:string[]) {
  const guide=guides.get(path);
  if(!guide || !published.includes(path))return;
  return {answers:guide.answers,related:guide.related.filter(key=>published.includes(key))};
}
