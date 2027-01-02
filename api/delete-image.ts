import {loginBusiness} from '../lib/loginBusiness.mjs';
import { VercelRequest, VercelResponse } from "@vercel/node";
import { S3Client, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSupabaseUserFromRequest } from "../lib/supabaseAuthRequest.js";
import { applyApiCors } from "../lib/apiCors.js";

type S3DeleteSender = {
  send: (command: DeleteObjectCommand) => Promise<unknown>;
};

const r2 = new S3Client({
  region: "auto",
  endpoint: `https://${process.env.CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (process.env.VERCEL_ENV === 'preview' && process.env.CS_BUSINESS_STAGE === '1')
    return res.status(403).json({error:'Disabled in isolated business staging'});
  if (applyApiCors(req, res)) return;

  if (req.method !== "POST") return res.status(405).end();

  const authResult = await getSupabaseUserFromRequest(req.headers.authorization);
  if (authResult.ok === false) {
    return res.status(401).json({ error: authResult.error });
  }
  if (req.headers['x-cs-business'] !== undefined || req.headers['x-cs-generation'] !== undefined)
    return res.status(403).json({error:'Scoped deletions require a verified cleanup job'});
  const binding=await loginBusiness(req.headers.authorization,authResult.userId);
  if(!binding)return res.status(503).json({error:'Business unavailable. Retry before deleting.'});
  const userId=binding.namespace;

  const { key } = req.body;
  if (!key) return res.status(400).json({ error: "key is required" });

  const safeKey = String(key).replace(/^\/+/, "");
  if (safeKey.includes("..")) {
    return res.status(400).json({ error: "Invalid key" });
  }
  const allowed =
    safeKey.startsWith(`${userId}/`) ||
    safeKey.startsWith(`products/${userId}/`) ||
    safeKey.startsWith(`users/${userId}/`);
  if (!allowed) {
    return res.status(403).json({ error: "Not allowed to delete this object" });
  }

  try {
    await (r2 as unknown as S3DeleteSender).send(
      new DeleteObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME!,
        Key: safeKey,
      })
    );
    console.log(`🗑️ Deleted R2 object: ${safeKey}`);
    return res.status(200).json({ success: true });
  } catch (err) {
    console.error("Failed to delete R2 object:", err);
    return res.status(500).json({ error: "Failed to delete image" });
  }
}
