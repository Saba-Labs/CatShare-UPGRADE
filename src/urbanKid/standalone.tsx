import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import BrandSite from './BrandSite';
import { openPrivatePackage } from './privatePreview';

function DesignPreview() {
  const picker = useRef<HTMLInputElement>(null);
  const [render, setRender] = useState<((name: string) => string) | null>(null);
  const [width, setWidth] = useState('100%');
  const [status, setStatus] = useState('');

  async function open(file: File) {
    setStatus('Checking the file…');
    try {
      const pages = await openPrivatePackage(file);
      setRender(() => pages);
      setStatus('');
    } catch {
      setStatus('Please choose the original urbanKID-Blush.zip without unzipping or changing it.');
    }
  }

  if (!render) return <main><section>
    <small>urbanKID · Blush</small>
    <h1>Preview your website</h1>
    <p>Choose <b>urbanKID-Blush.zip</b> to explore the design. The file stays on this device.</p>
    <input ref={picker} hidden type="file" accept=".zip" onChange={e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) void open(file);
    }} />
    <button onClick={() => picker.current?.click()}>Choose ZIP file</button>
    <p role="status">{status || 'No CatShare login needed. This preview cannot change your store.'}</p>
  </section></main>;

  return <div className="viewer">
    <header><strong>urbanKID · Blush</strong>
      <select aria-label="Screen width" value={width} onChange={e => setWidth(e.target.value)}>
        <option value="100%">Full width</option><option value="768px">Tablet</option><option value="390px">Mobile</option>
      </select>
      <button onClick={() => setRender(null)}>Close preview</button>
    </header>
    <div className="canvas" style={{ maxWidth: width }}><BrandSite preview localPage={render} /></div>
  </div>;
}

createRoot(document.getElementById('root')!).render(<MemoryRouter><DesignPreview /></MemoryRouter>);
