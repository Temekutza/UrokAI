import { useCallback, type KeyboardEvent } from 'react';
import type { Grade } from './types';

interface Hotkeys {
  onGrade: (grade: Grade) => void;
  onNext: () => void;
  onFragment: (target: HTMLElement | null) => boolean;
}

const grades: Record<string, Grade | undefined> = { '1': 1, '2': 2, '3': 3, '4': 4, '5': 5 };

export const useWorkspaceHotkeys = ({ onGrade, onNext, onFragment }: Hotkeys) => {
  return useCallback((event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target?.isContentEditable || target?.closest('input, textarea, select, [role="textbox"]')) return;

    const grade = grades[event.key];
    if (grade !== undefined) {
      event.preventDefault();
      onGrade(grade);
    } else if (event.key === 'Enter' && !target?.closest('button, a, [role="button"]')) {
      event.preventDefault();
      onNext();
    } else if (event.key === 'Tab' && !event.shiftKey && onFragment(target)) {
      event.preventDefault();
    }
  }, [onFragment, onGrade, onNext]);
};
