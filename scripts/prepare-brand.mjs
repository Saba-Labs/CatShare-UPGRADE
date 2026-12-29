// Optional brand files never belong in source control. Only a pinned package may supply scripts.
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import JSZip from 'jszip';

const { URBANKID_THEME_URL: url, VITE_URBANKID_STORE_ID: id } = process.env;
if (id?.trim()) {
  let bytes;
  if (url) {
    if (new URL(url).protocol !== 'https:') throw new Error('Brand download requires HTTPS');
    const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) })
      .catch(() => { throw new Error('Brand package unavailable'); });
    if (!res.ok) throw new Error('Brand package download failed');
    bytes = Buffer.from(await res.arrayBuffer());
  } else {
    bytes = await readFile('urbanKID-Blush.zip');
  }
  if (createHash('sha256').update(bytes).digest('hex') !==
      '3e16252e3697670e926974e4dc9a11130f31f26554484e22502fcef7c8d0dcf8') {
    throw new Error('Unexpected brand archive. Use the approved original ZIP.');
  }
  const zip = await JSZip.loadAsync(bytes);
  for (const file of Object.values(zip.files)) {
    if (file.dir) continue;
    const path = join('public/themes/urbankid', file.name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, await file.async('nodebuffer'));
  }
}
