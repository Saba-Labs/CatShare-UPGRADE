import type { HTMLAttributes, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDesktopPopupBlur } from '../hooks/useDesktopPopupBlur';

/**
 * Canonical desktop popup backdrop — matches Manage Catalogues.
 * Full-viewport dim + blur; on desktop, PopupLayer also blurs the workspace chrome.
 */
export const POPUP_BACKDROP_CLASS =
  'fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm';

type PopupLayerProps = {
  children: ReactNode;
  /** When false, children are not rendered and desktop blur is not applied. Default true. */
  open?: boolean;
};

/**
 * Required wrapper for every app popup/dialog.
 * Portals to document.body and enables full desktop workspace blur
 * (sidebar + main), same as Manage Catalogues.
 */
export default function PopupLayer({ children, open = true }: PopupLayerProps) {
  useDesktopPopupBlur(open);
  if (!open || typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}

type AppPopupProps = {
  children: ReactNode;
  open?: boolean;
  onClose?: () => void;
  /** Extra classes merged onto the backdrop (e.g. px-4). */
  className?: string;
  /** Override z-index utility if stacking above another popup. */
  zClassName?: string;
} & Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'children'>;

/**
 * Ready-made centered popup shell: PopupLayer + standard backdrop.
 * Prefer this for new dialogs; put panel markup as children.
 */
export function AppPopup({
  children,
  open = true,
  onClose,
  className = '',
  zClassName = 'z-[100]',
  ...rest
}: AppPopupProps) {
  return (
    <PopupLayer open={open}>
      <div
        {...rest}
        role={rest.role ?? 'presentation'}
        className={`fixed inset-0 ${zClassName} flex items-center justify-center bg-black/40 backdrop-blur-sm ${className}`.trim()}
        onClick={onClose}
      >
        {children}
      </div>
    </PopupLayer>
  );
}
