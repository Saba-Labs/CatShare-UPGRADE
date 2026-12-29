import { getSupabaseClient } from '../supabaseClient';
import { openPrivatePackage } from './privatePreview';

export async function canEditBlush(sid: string) {
  const { data, error } = await getSupabaseClient().rpc('catshare_blush_theme', { sid, mode: 'check' });
  return !error && data === 'allowed';
}

export async function loadBlush(sid: string, editor: boolean) {
  const { data, error } = await getSupabaseClient().rpc('catshare_blush_theme', {
    sid, mode: editor ? 'editor' : 'published',
  });
  if (error || typeof data !== 'string' || data.length > 5400000) throw new Error('Theme unavailable');
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return openPrivatePackage(new Blob([bytes]));
}
