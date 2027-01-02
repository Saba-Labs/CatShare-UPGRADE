import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import BrandEditor from './BrandEditor';
import { openPrivatePackage } from './privatePreview';

import { parseDraft, type Edits } from './edits';

const archiveKey = 'blush:local:zip';
const draftKey = 'blush:local:draft';
function forget() {
  try {
    sessionStorage.removeItem(archiveKey);
    sessionStorage.removeItem(draftKey);
  } catch { /* browser storage unavailable */ }
}

function DesignPreview() {
  const picker = useRef<HTMLInputElement>(null);
  const [render, setRender] = useState<((name: string) => string) | null>(null);
  const [width, setWidth] = useState('100%');
  const [status, setStatus] = useState('');

  const [edits, setEdits] = useState<Edits>({});
  const [loading,setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const encoded = sessionStorage.getItem(archiveKey);
        if (!encoded) return;
        if (encoded.length > 5400000) throw Error();
        const binary = atob(encoded);
        const bytes = new Uint8Array(binary.length);
        for(let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
        const pages = await openPrivatePackage(new Blob([bytes]));
        if (!alive) return;
        const saved = sessionStorage.getItem(draftKey);
        if (saved) setEdits(parseDraft(saved));
        setRender(() => pages);
      } catch {
        if (alive) setStatus('Could not restore this tab. Reopen the original ZIP and import your downloaded draft.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  function update(next: Edits) {
    setEdits(next);
    try {
      if (!sessionStorage.getItem(archiveKey)) throw Error();
      sessionStorage.setItem(draftKey, JSON.stringify({version:'blush-1',edits:next}));
      setStatus('');
    } catch {
      setStatus('Tab storage full. Download your draft before refreshing.');
    }
  }

  async function open(file: File) {
    setStatus('Checking the file…');
    try {
      const pages = await openPrivatePackage(file);
      forget();
      setEdits({});
      setRender(() => pages);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let raw = '';
        for(let i=0;i<bytes.length;i+=16384) raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
        sessionStorage.setItem(archiveKey,btoa(raw));
        setStatus('');
      } catch {
        setStatus('Browser storage unavailable. Download your draft before reloading.');
      }
    } catch {
      setStatus('Please choose the original urbanKID-Blush.zip without unzipping or changing it.');
    }
  }

  if (loading) return <main>Restoring local design…</main>;
  if (!render) return <main><section>
    <small>urbanKID · Blush</small>
    <h1>Local design preview</h1>
    <p>Choose <b>urbanKID-Blush.zip</b> to edit the design. The design and edits stay in this tab across reloads. Download a draft before closing.</p>
    <input ref={picker} hidden type="file" accept=".zip" onChange={e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) void open(file);
    }} />
    <button onClick={() => picker.current?.click()}>Choose ZIP file</button>
    <p role="status">{status || 'No CatShare login needed. This preview cannot change your store.'}</p>
  </section></main>;

  return <div className="viewer">
    <header><strong>Blush · Local design</strong>
      <span role="status">{status || 'Design only · No live catalogue or publishing'}</span>
      <select aria-label="Screen width" value={width} onChange={e => setWidth(e.target.value)}>
        <option value="100%">Full width</option><option value="768px">Tablet</option><option value="390px">Mobile</option>
      </select>
      <button onClick={() => { if (window.confirm('Close editor? Download your draft first to keep your changes.')) {forget();setEdits({});setRender(null);setStatus('');} }}>Close editor</button>
    </header>
    <BrandEditor edits={edits} onChange={update} width={width} localPage={render} />
  </div>;
}

// Show only the new form, with no private archive, session or delivery capability.
if (new URLSearchParams(location.search).has('enquiry')) {
  const main = document.createElement('main');
  document.getElementById('root')!.append(main);
  document.title = 'urbanKID · Business enquiry preview';
  void Promise.all([import('./enquiry'),import('./enquiry.css?inline')]).then(([form,styles]) =>
    form.bindEnquiry(document,true,styles.default));
} else {
  createRoot(document.getElementById('root')!).render(<MemoryRouter><DesignPreview /></MemoryRouter>);
}
