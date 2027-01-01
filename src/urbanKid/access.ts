import { isBrandStore } from './policy';
import { getSupabaseClient } from '../supabaseClient';
import { openPrivatePackage } from './privatePreview';

export async function canEditBlush(sid: string) {
  if (!isBrandStore(sid)) return false;
  const { data, error } = await getSupabaseClient().rpc('catshare_blush_theme', { sid, mode: 'check' });
  return !error && data === 'allowed';
}

async function unpack(data: unknown) {
  if (typeof data !== 'string' || data.length > 5400000) throw new Error('Theme unavailable');
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return openPrivatePackage(new Blob([bytes]));
}

type Render = (page: string, liveBrand?: boolean) => string;
let published: { sid: string; render: Render } | undefined;

export async function loadBlush(sid: string, editor: boolean) {
  if (!isBrandStore(sid)) throw new Error('Theme unavailable');
  if (!editor && published?.sid === sid) return published.render;
  // Only the pinned design archive survives an editor reload in this tab.
  // Access, drafts, prices and inventory must always come from the server.
  const key = 'catshare:blush:editor:' + sid;
  if (editor) {
    let saved: string | null = null;
    try { saved = sessionStorage.getItem(key); } catch { /* storage disabled */ }
    if (saved) {
      if (!await canEditBlush(sid)) {
        try { sessionStorage.removeItem(key); } catch { /* storage disabled */ }
        throw new Error('Theme unavailable');
      }
      try { return await unpack(saved); } catch { /* stale or invalid archive, fetch once */ }
    }
  }
  const { data, error } = await getSupabaseClient().rpc('catshare_blush_theme', {
    sid, mode: editor ? 'editor' : 'published',
  });
  if (error || typeof data !== 'string') throw new Error('Theme unavailable');
  const render = await unpack(data);
  if (editor) {
    try { sessionStorage.setItem(key, data); } catch { /* quota exceeded, continue without cache */ }
  } else {
    published = { sid, render };
  }
  return render;
}
