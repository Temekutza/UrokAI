import { useSyncExternalStore } from 'react';
import { initialWorkspace } from './demoContent';
import type { Workspace } from './types';

const listeners = new Set<() => void>();
let workspace = initialWorkspace;
const getWorkspace = () => workspace;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const useWorkspace = () => useSyncExternalStore(subscribe, getWorkspace);
export const readWorkspace = () => workspace;

export const saveWorkspace = (update: (current: Workspace) => Workspace) => {
  workspace = update(workspace);
  for (const listener of listeners) listener();
};
