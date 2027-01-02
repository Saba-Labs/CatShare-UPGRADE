import {prepareEnquiry} from './urbanKidFields.mjs';
import {createHmac} from 'node:crypto';

const inbox = 'business@urbankid.in';
const host = 'www.urbankid.in';

export async function urbanKidEnquiry(req, res, db, env=process.env, send=fetch) {
  res.setHeader('Cache-Control','no-store');
  const fail = status => res.status(status).json({accepted:false});
  if (req.method !== 'POST' || req.headers.host !== host ||
      req.headers.origin !== 'https://'+host || env.VERCEL_ENV !== 'production') return fail(403);
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return fail(415);
  const {fields, website, requestId} = req.body || {};
  const {errors,message,email,topic} = prepareEnquiry(fields);
  if (website || Object.keys(errors).length ||
      message.length > 5000 || typeof requestId !== 'string' ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId)) return fail(400);

  const key = env.URBANKID_RESEND_API_KEY;
  const ip = req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'];
  if (!key || !env.SUPABASE_SERVICE_ROLE_KEY || !env.URBANKID_ENQUIRY_SALT || typeof ip !== 'string') return fail(503);
  try {
    const fingerprint = createHmac('sha256',env.URBANKID_ENQUIRY_SALT).update(ip.split(',')[0].trim()).digest('hex');
    const {data,error} = await db.rpc('record_urbankid_enquiry',{
      request_id:requestId, client_hash:fingerprint, enquiry:message
    });
    if (error) return fail(503);
    if (data === 'limited') return fail(429);
    if (data === 'sent') return res.status(200).json({accepted:true});
    if (data !== 'pending') return fail(403);

    const result = await send('https://api.resend.com/emails',{
      method:'POST',signal:AbortSignal.timeout(8000),
      headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'urbankid/'+requestId},
      body:JSON.stringify({from:'urbanKID <enquiries@urbankid.in>',to:[inbox],
        reply_to:email,subject:'urbanKID · '+topic,text:message})
    });
    if (!result.ok || !(await result.json())?.id) return fail(502);
    // Provider acceptance is distinct from inbox delivery.
    try { await db.rpc('accept_urbankid_enquiry',{request_id:requestId}); } catch { /* idempotent retry */ }
    return res.status(200).json({accepted:true});
  } catch { return fail(503); }
}
