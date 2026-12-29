import { useEffect, useRef, useState } from 'react';
import { canPreview, openPrivatePackage } from './privatePreview';
import BrandSite from './BrandSite';

export default function PreviewPicker({ storeId }: { storeId: string }) {
  const [allowed, setAllowed] = useState(false);
  const [pages, setPages] = useState<((page: string) => string) | null>(null);
  const [status, setStatus] = useState('');
  const [width, setWidth] = useState('100%');
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let active = true;
    canPreview(storeId).then(ok => { if (active) setAllowed(ok); }).catch(() => {});
    return () => { active = false; };
  }, [storeId]);
  if (!allowed) return null;

  async function preview(file: File) {
    setStatus('Checking package…');
    try {
      const render = await openPrivatePackage(file);
      setPages(() => render);
      modal.current?.showModal();
      setStatus('');
    } catch {
      setStatus('Choose the original urbanKID-Blush.zip file.');
    }
  }

  return (
    <div style={{ padding: '9px 18px', color: '#322337', background: '#ffedf1', fontSize: 14 }}>
      <label>Preview urbanKID · Blush{' '}
        <input type="file" accept=".zip" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void preview(file);
        }} />
      </label>
      <span role="status">{status || 'Local preview only. No upload or publishing.'}</span>
      <dialog ref={modal} aria-label="Private urbanKID preview" onClose={() => setPages(null)}
        style={{ width: '96vw', height: '94vh', margin: 'auto', padding: 0, border: 0, borderRadius: 14, background: '#ece8eb' }}>
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', padding: 12, gap: 12, background: 'white' }}>
            <strong>urbanKID · Private preview</strong>
            <select aria-label="Screen width" value={width} onChange={e => setWidth(e.target.value)}>
              <option value="100%">Desktop</option><option value="768px">Tablet</option><option value="390px">Mobile</option>
            </select>
            <button type="button" style={{ marginLeft: 'auto' }} onClick={() => modal.current?.close()}>Close preview</button>
          </div>
          <div style={{ flex: 1, minHeight: 0, width, maxWidth: '100%', margin: 'auto' }}>
            {pages && <BrandSite preview localPage={pages} />}
          </div>
        </div>
      </dialog>
    </div>
  );
}
