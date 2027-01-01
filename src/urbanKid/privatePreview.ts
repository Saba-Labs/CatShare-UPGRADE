// Presentation eligibility only. The archive is user-supplied and never sent to CatShare.
export async function digest(bytes: ArrayBuffer) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
}

export async function canPreview(storeId: string) {
  return (await digest(new TextEncoder().encode(storeId).buffer as ArrayBuffer)) ===
    'a09cb0ed3fc17f255b498e4b9bc194e24c6c9f44722072693d6de36b6ad1ff31';
}

export async function openPrivatePackage(file: Blob) {
  if (file.size > 4_000_000) throw new Error('Invalid size');
  const bytes = await file.arrayBuffer();
  // Scripts run in the same origin, so never unzip or render unapproved content.
  if (await digest(bytes) !== '3e16252e3697670e926974e4dc9a11130f31f26554484e22502fcef7c8d0dcf8') {
    throw new Error('Unexpected package');
  }
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(bytes);
  const files = new Map<string, string>();
  await Promise.all(Object.values(zip.files).map(async entry => {
    if (entry.dir) return;
    if (entry.name.startsWith('assets/')) {
      const ext = entry.name.split('.').pop();
      const mime = ext === 'woff' ? 'font/woff' : ext === 'svg' ? 'image/svg+xml' : 'image/' + ext;
      files.set(entry.name, 'data:' + mime + ';base64,' + await entry.async('base64'));
    } else {
      files.set(entry.name, await entry.async('string'));
    }
  }));
  const read = (name: string) => {
    const content = files.get(name);
    if (!content) throw new Error('Incomplete package');
    return content;
  };
  return (page: string, liveBrand = false) => {
    const scripts: string[] = [];
    return read(page + '.txt')
      .replace('<meta name="robots" content="noindex">', tag => liveBrand ? '' : tag)
      .replace("img-src 'self'", "font-src data:; img-src data: 'self'")
      .replace(/<link rel="stylesheet" href="\/themes\/urbankid\/([\w-]+\.css)">/g,
        (_, name) => '<style>' + read(name) + '</style>')
      .replace(/<script defer src="\/themes\/urbankid\/([\w-]+\.js)"><\/script>/g, (_, name) => {
        if (name !== 'analytics.js' || liveBrand) scripts.push('<script>' + read(name) + '</script>');
        return '';
      })
      .replace(/\/themes\/urbankid\/(assets\/[\w./-]+)/g, (_, name) => read(name))
      .replace('</body>', () => scripts.join('') + '</body>');
  };
}
