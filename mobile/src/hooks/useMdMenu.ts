import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MdMenu } from '@material/web/menu/menu';

/**
 * Shared imperative open/close & event sync hook for `@material/web` `<md-menu>`.
 * Uses a callback ref so `closed`/`closing` Lit events attach even when `<md-menu>`
 * mounts conditionally after initial render. Falls back to setting `.open` directly
 * when imperative `.show()`/`.close()` are absent (e.g., in jsdom).
 */
export function useMdMenu<TAnchor extends HTMLElement = HTMLElement>() {
  const [menuEl, setMenuEl] = useState<MdMenu | null>(null);
  const menuElRef = useRef<MdMenu | null>(null);
  const anchorRef = useRef<TAnchor | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const menuRef = useCallback((node: MdMenu | null) => {
    menuElRef.current = node;
    setMenuEl(node);
  }, []);

  useEffect(() => {
    if (!menuEl) return;

    const handleClosed = () => setIsOpen(false);
    menuEl.addEventListener('closed', handleClosed);
    menuEl.addEventListener('closing', handleClosed);

    return () => {
      menuEl.removeEventListener('closed', handleClosed);
      menuEl.removeEventListener('closing', handleClosed);
    };
  }, [menuEl]);

  const toggle = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    const menu = menuElRef.current;
    if (!menu) {
      setIsOpen((prev) => !prev);
      return;
    }
    if (anchorRef.current) {
      menu.anchorElement = anchorRef.current;
    }
    if (menu.open) {
      if (typeof menu.close === 'function') {
        menu.close();
      } else {
        menu.open = false;
      }
      setIsOpen(false);
    } else {
      if (typeof menu.show === 'function') {
        menu.show();
      } else {
        menu.open = true;
      }
      setIsOpen(true);
    }
  }, []);

  const close = useCallback(() => {
    const menu = menuElRef.current;
    if (menu?.open) {
      if (typeof menu.close === 'function') {
        menu.close();
      } else {
        menu.open = false;
      }
    }
    setIsOpen(false);
  }, []);

  return { menuRef, anchorRef, isOpen, toggle, close };
}
