import { useEffect } from 'react';

let openPopups = 0;

export function useDesktopPopupBlur(open: boolean) {
  useEffect(() => {
    if (!open) return;
    openPopups += 1;
    document.body.classList.add('desktop-popup-open');
    return () => {
      openPopups -= 1;
      if (openPopups === 0) document.body.classList.remove('desktop-popup-open');
    };
  }, [open]);
}
