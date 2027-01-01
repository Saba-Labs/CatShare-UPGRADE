// The server checks the current authenticated account. This page never follows the OAuth link.
async function permitted(client) {
  const result = await client.rpc('catshare_login_review_eligible');
  if (result.error) throw new Error('Unable to confirm eligibility');
  return result.data === true;
}

export async function checkAccount(client, expectedId) {
  const auth = client.auth;
  const {data, error} = await auth.getUser();
  const user = data?.user;
  if (error || !user) return {state:'signin'};
  if (!await permitted(client) || (expectedId && expectedId !== user.id)) return {state:'blocked'};
  const identities = user.identities || [];
  if (!user.email_confirmed_at || user.new_email || identities.length !== 1 ||
      identities[0].provider !== 'google' || identities[0].identity_data?.email !== user.email)
    return {state:'changed'};
  if (!expectedId) return {state:'ready',id:user.id,email:user.email};
  const result = await auth.linkIdentity({provider:'google',options:{skipBrowserRedirect:true}});
  if (result.error?.code === 'manual_linking_disabled') return {state:'disabled'};
  if (result.error || !result.data?.url) return {state:'unknown'};
  return {state:new URL(result.data.url).origin === 'https://accounts.google.com' ? 'enabled' : 'unknown'};
}
