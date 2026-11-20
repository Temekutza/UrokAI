import { useSyncExternalStore } from 'react';
import { getPage } from './getPage';

const subscribe = (notify: () => void) => {
  window.addEventListener('hashchange', notify);
  return () => window.removeEventListener('hashchange', notify);
};

export const usePage = () => useSyncExternalStore(subscribe, getPage);
