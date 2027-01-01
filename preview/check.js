import {createClient} from '@supabase/supabase-js';
import {checkAccount} from './eligibility.js';

const messages = {
  signin:['Sign in first','Use your existing business login in this preview, then return here and reload. Do not register the spare account.'],
  blocked:['Account unavailable','This check is restricted to the two existing accounts. If you switched accounts, reload this page.'],
  changed:['Account needs review','The current sign-in methods or email have changed. Stop here.'],
  ready:['Ready to check',''],
  disabled:['Manual linking is disabled','Stop here. Keep your existing logins and share this result with the project owner.'],
  enabled:['Manual linking is available','Supabase returned a Google sign-in link. It was discarded. The actual switch still needs testing.'],
  unknown:['Could not confirm linking','Reload and try once more. Keep both existing sign-ins unchanged.']
};
const button = document.getElementById('check');
function show({state,email}) {
  document.getElementById('state').textContent = messages[state][0];
  document.getElementById('detail').textContent = email || messages[state][1];
  document.getElementById('signin').hidden = state !== 'signin';
  button.hidden = state !== 'ready';
}
async function init(){
  if (!location.hostname.endsWith('.vercel.app') || window.top !== window.self) return show({state:'blocked'});
  const client = createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_ANON_KEY,
    {auth:{detectSessionInUrl:false,autoRefreshToken:false}});
  const result = await checkAccount(client);
  show(result);
  if(result.state === 'ready') button.onclick = async () => {
    button.disabled = true;
    button.textContent = 'Checking…';
    try { show(await checkAccount(client,result.id)); }
    catch { show({state:'unknown'}); }
  };
}
init().catch(()=>show({state:'unknown'}));
