import { useSyncExternalStore } from 'react';
import type { AssistantEngine } from './backend';

const storageKey = 'urokai.assistantEngine';

const readStored = (): AssistantEngine => {
  try {
    const value = localStorage.getItem(storageKey);
    if (value === 'ollama' || value === 'yandex') return value;
  } catch {
    /* storage can be blocked */
  }
  return 'ollama';
};

let engine: AssistantEngine = readStored();
const listeners = new Set<() => void>();

export const currentEngine = (): AssistantEngine => engine;

export const setAssistantEngine = (next: AssistantEngine) => {
  if (next !== 'ollama' && next !== 'yandex') return;
  if (next === engine) return;
  engine = next;
  try {
    localStorage.setItem(storageKey, next);
  } catch {
    /* the choice still applies for this tab */
  }
  listeners.forEach((listener) => listener());
};

export const useAssistantEngine = (): AssistantEngine => useSyncExternalStore(
  (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  currentEngine,
  () => 'ollama',
);

export const engineLabel = (provider: string): string => {
  if (provider === 'yandex-art') return 'Облачная · иллюстрация';
  if (provider === 'yandex') return 'Облачная';
  if (provider === 'local') return 'Черновик';
  return 'Локальная';
};
