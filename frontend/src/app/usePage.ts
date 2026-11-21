import { useSyncExternalStore } from 'react';
import { getRoute } from './getPage';

const subscribe = (notify: () => void) => {
  window.addEventListener('hashchange', notify);
  return () => window.removeEventListener('hashchange', notify);
};

const getHash = () => window.location.hash;

export function useRoute() {
  useSyncExternalStore(subscribe, getHash);
  return getRoute();
}

