import { useSyncExternalStore } from 'react';

export const INTERNAL_HASH_EVENT = 'amclub:urlhash';

const subscribe = (callback: () => void) => {
  window.addEventListener('hashchange', callback);
  window.addEventListener('popstate', callback);
  window.addEventListener(INTERNAL_HASH_EVENT, callback);
  return () => {
    window.removeEventListener('hashchange', callback);
    window.removeEventListener('popstate', callback);
    window.removeEventListener(INTERNAL_HASH_EVENT, callback);
  };
};

export function useUrlHash() {
  return useSyncExternalStore(subscribe, () => window.location.hash, () => '');
}
