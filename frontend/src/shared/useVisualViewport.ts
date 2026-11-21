import { useEffect } from 'react';

const editingSelector = 'input, textarea, select, [contenteditable="true"]';

export function useVisualViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = document.documentElement;

    const sync = () => {
      const height = viewport?.height ?? window.innerHeight;
      const offset = viewport?.offsetTop ?? 0;
      root.style.setProperty('--app-vvh', `${Math.round(height)}px`);
      root.style.setProperty('--app-vv-top', `${Math.round(offset)}px`);
      const active = document.activeElement;
      const editing = active instanceof HTMLElement && active.matches(editingSelector);
      root.dataset.keyboard = editing && window.innerHeight - height > 140 ? 'open' : 'closed';
    };

    sync();
    viewport?.addEventListener('resize', sync);
    viewport?.addEventListener('scroll', sync);
    window.addEventListener('focusin', sync);
    window.addEventListener('focusout', sync);
    return () => {
      viewport?.removeEventListener('resize', sync);
      viewport?.removeEventListener('scroll', sync);
      window.removeEventListener('focusin', sync);
      window.removeEventListener('focusout', sync);
      root.style.removeProperty('--app-vvh');
      root.style.removeProperty('--app-vv-top');
      delete root.dataset.keyboard;
    };
  }, []);
}
