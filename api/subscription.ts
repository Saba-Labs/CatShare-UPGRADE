import {loginBusiness} from '../lib/loginBusiness.mjs';
// api/subscription.ts — Pro entitlement: paid subscription OR 14-day trial from account creation
import { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseUserFromRequest } from "../lib/supabaseAuthRequest.js";
import {
  computePaidPro,
  computeTrialEndsAtIso,
  computeHasProAccess,
  isTrialPeriodActive,
  TRIAL_DAYS,
} from "../lib/subscriptionEntitlement.mjs";

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-CS-Business, X-CS-Generation");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const authResult = await getSupabaseUserFromRequest(req.headers.authorization);
  if (authResult.ok === false) {
    return res.status(401).json({ error: authResult.error });
  }
  // A trial belongs to the login. The paid record follows the existing
  // business namespace. Never downgrade a plan on a failed lookup.
  const isolated=process.env.VERCEL_ENV==='preview' && process.env.CS_BUSINESS_STAGE==='1';
  const bid=req.headers['x-cs-business'], epoch=req.headers['x-cs-generation'];
  res.setHeader('Cache-Control','private, no-store');
  try {
    const trialEndsAt = computeTrialEndsAtIso(authResult.user.created_at);
    let subRow;
    if(isolated){
      if(typeof bid!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(bid)||
         typeof epoch!=='string'||!/^[1-9]\d{0,8}$/.test(epoch)){
        return res.status(403).json({error:'Select a business first'});
      }
      const response=await fetch(new URL('/rest/v1/rpc/cs_business_plan',process.env.SUPABASE_URL!),{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
        headers:{Authorization:req.headers.authorization!,apikey:process.env.SUPABASE_SERVICE_ROLE_KEY!,
          'Content-Type':'application/json'},
        body:JSON.stringify({bid,epoch:Number(epoch)})
      });
      if(!response.ok)return res.status(403).json({error:'Refresh business access'});
      subRow=await response.json();
    }else{
      if(bid!==undefined||epoch!==undefined)return res.status(403).json({error:'Business switching unavailable'});
      const binding=await loginBusiness(req.headers.authorization,authResult.userId);
      if(!binding)return res.status(503).json({error:'Unable to verify the current business'});
      const {data,error}=await supabase.from("user_subscriptions").select("*")
        .eq("user_id",binding.namespace).maybeSingle();
      if(error)throw error;
      subRow=data;
    }

    const paidPro = computePaidPro(subRow);
    const isPro = computeHasProAccess({ paidPro, trialEndsAtIso: trialEndsAt });
    const isTrialActive = !paidPro && isTrialPeriodActive(trialEndsAt);

    const subscription = subRow
      ? {
          platform: subRow.platform,
          productId: subRow.product_id,
          status: subRow.status,
          expiresAt: subRow.expires_at,
          createdAt: subRow.created_at ?? subRow.updated_at,
          updatedAt: subRow.updated_at,
        }
      : null;

    return res.status(200).json({
      isPro,
      isPaidPro: paidPro,
      isTrialActive,
      trialEndsAt,
      trialDays: TRIAL_DAYS,
      subscription,
    });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: "Failed to load subscription" });
  }
}

