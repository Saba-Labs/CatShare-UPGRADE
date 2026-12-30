import {sections} from '../variants/showcase.ts';
import { pins } from './shelves.ts';
import { brandPages } from './policy.ts';

export type Edits = Record<string, string>;
export const pageNames = ['Home', 'Muslin', 'Our story', 'Resellers', 'Business enquiry', 'Manufacturing',
  'Parent guides', 'Size guide', 'Muslin vs jersey', 'Newborn checklist', 'Wash care'];
export const blocks = ['Hero slideshow', 'Our craft', 'Collections', 'Muslin', 'Parent guides', 'Our story', 'Reseller invitation'];
export const maxDraft = 1500000;

export function orderFor(value?: string) {
  const defaults = blocks.map((_, i) => i);
  const order = value?.split(',').map(Number);
  return order && order.length === blocks.length && defaults.every(i => order.includes(i)) && order[0] === 0 ? order : defaults;
}
export const blushColours={Rose:'#b53b61',Deep:'#98234c',Blush:'#fff0f2',Ink:'#242341',Paper:'#fffdfb'};
const hex=/^#[0-9a-f]{6}$/i;
export function validPhoto(value: string) {
  if(value.startsWith('https://') && value.length<=4096){
    try {
      const url=new URL(value);
      return !url.username && !url.password && url.protocol==='https:';
    } catch { return false; }
  }
  return value.length < 450000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value);
}
export function parseDraft(source: string): Edits {
  if (source.length > maxDraft) throw Error('Draft is too large.');
  const draft = JSON.parse(source);
  if (draft.version !== 'blush-1' || !draft.edits || typeof draft.edits !== 'object' || Array.isArray(draft.edits)) throw Error('Choose a Blush draft.');
  for (const [key, value] of Object.entries(draft.edits)) {
    if (typeof value !== 'string') throw Error('Invalid value.');
    if(Object.keys(blushColours).some(name=>key==='colour:'+name)&&hex.test(value))continue;
    if (['picks:arrivals','picks:best'].includes(key) && pins(value).length) continue;
    if (['arrivals','best','offers'].includes(key) && (value==='off'||(key!=='offers'&&pins(value).length))) continue;
    if(key==='variantSections'&&sections(value).length)continue;
    if (key.startsWith('hanger:') && key.length>7 && key.length<308 && validPhoto(value)) continue;
    if (key === 'order' && orderFor(value).join(',') === value) continue;
    if (/^hide[13456]$/.test(key) && value === 'yes') continue;
    const parts = /^(\d+):(text|img|alt)(\d+)$/.exec(key);
    if (!parts || Number(parts[1]) >= brandPages.length ||
        (parts[2] === 'img' ? !validPhoto(value) : value.length > 3000)) throw Error('Unsupported field.');
  }
  return draft.edits;
}

export type Field = { key: string; original: string; element: HTMLElement; node?: Text; label: string };
export function bindContent(doc: Document, page: string) {
  const main = doc.querySelector('main')!;
  const prefix = brandPages.indexOf(page) + ':';
  const fields: Field[] = [];
  const walker = doc.createTreeWalker(main, 4);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const element = node.parentElement;
    if (!element || !node.textContent?.trim() || element.closest('svg,script,style,form,dialog,button,output,select,.sr-only,[aria-live],[data-credits],#slide-status')) continue;
    fields.push({ key: prefix + 'text' + fields.length, element, node: node as Text,
      original: node.textContent, label: element.closest('h1,h2,h3,h4') ? 'Heading' : element.closest('a') ? 'Link label' : 'Text' });
  }
  main.querySelectorAll('img').forEach((img, i) => {
    fields.push({ key: prefix + 'img' + i, original: img.getAttribute('src') || '', element: img, label: 'Photo ' + (i + 1) });
    fields.push({ key: prefix + 'alt' + i, original: img.alt, element: img, label: 'Image description' });
  });
  const sections = page === '' ? Array.from(main.querySelectorAll<HTMLElement>(':scope > section')) : [];
  let lastOrder = '';
  function apply(edits: Edits) {
    for(const [name,fallback] of Object.entries(blushColours)){
      const value=edits['colour:'+name];
      doc.documentElement.style.setProperty('--'+name.toLowerCase(),hex.test(value)?value:fallback);
    }
    for (const field of fields) {
      const value = edits[field.key];
      if (field.node) {
        const next = typeof value === 'string' ? value : field.original;
        if (field.node.data !== next) field.node.data = next;
      } else {
        const photo = field.key.includes(':img');
        const name = photo ? 'src' : 'alt';
        const next = typeof value === 'string' && (!photo || validPhoto(value)) ? value : field.original;
        if (field.element.getAttribute(name) !== next) field.element.setAttribute(name, next);
      }
    }
    if (sections.length !== blocks.length) return;
    const nextOrder = orderFor(edits.order || (main.querySelector('.bs-home') ? '0,2,1,3,4,5,6' : undefined));
    if (nextOrder.join() !== lastOrder && (lastOrder || edits.order)) {
      nextOrder.forEach(i => main.appendChild(sections[i]));
    }
    lastOrder = nextOrder.join();
    sections.forEach((section, i) => { section.hidden = i !== 0 && i !== 2 && edits['hide' + i] === 'yes'; });
  }
  return { fields, sections, apply, doc };
}
export type Binding = ReturnType<typeof bindContent>;
