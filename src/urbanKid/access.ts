import { getSupabaseClient } from '../supabaseClient';
import { openPrivatePackage } from './privatePreview';

export async function canEditBlush(sid: string) {
  const { data, error } = await getSupabaseClient().rpc('catshare_blush_theme', { sid, mode: 'check' });
  return !error && data === 'allowed';
}

// Reuse the verified design in the same storefront session.
let cached: { key: string; render: (page:string) => string } | undefined;
export async function loadBlush(sid: string, editor: boolean) {
  const key = sid + '/' + editor;
  if (cached?.key === key) return cached.render;
  const { data, error } = await getSupabaseClient().rpc('catshare_blush_theme', {
    sid, mode: editor ? 'editor' : 'published',
  });
  if (error || typeof data !== 'string' || data.length > 5400000) throw new Error('Theme unavailable');
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const render = await openPrivatePackage(new Blob([bytes]));
  cached = { key, render };
  return render;
}
