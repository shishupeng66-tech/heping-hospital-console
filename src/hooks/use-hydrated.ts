'use client';
import { useSyncExternalStore } from 'react';
const subscribe = () => () => {};
// Keep SSR forms disabled until React has attached their change handlers.
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );
}
