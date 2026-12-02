import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDesktopPopupBlur } from '../hooks/useDesktopPopupBlur';

export default function PopupLayer({ children }: { children: ReactNode }) {
  useDesktopPopupBlur(true);
  return createPortal(children, document.body);
}
