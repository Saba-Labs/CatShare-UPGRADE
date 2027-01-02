import React from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import TransferPreview from './TransferPreview'
createRoot(document.getElementById('practice')!).render(<>
  <a href="/settings/account#transfer" className="block rounded-xl bg-blue-600 p-3 text-center text-white font-semibold mb-4">Open Transfer ownership in CatShare</a>
  <TransferPreview />
</>)
