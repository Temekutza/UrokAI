import { memo, useCallback, useMemo, useState, type ChangeEvent } from 'react';
import type { DashboardAction, Page } from '../../app/navigation';
import { textMatches } from '../../shared/fuzzySearch';
import { useDebounce } from '../../shared/useDebounce';
import { VoiceField } from '../../shared/VoiceButton';
import { searchEntries } from './demoContent';
import { useWorkspace } from './workspaceStore';
import styles from './sections.module.css';

interface Result {
  title: string;
  detail: string;
  page: Page;
  action?: DashboardAction;
  itemId?: string;
  classId?: string;
}

interface ResultProps extends Result {
  onDone: (page: Page) => void;
  onAction: (action: DashboardAction, itemId?: string) => void;
  onClass: (id: string) => void;
}

const ResultRow = memo(function ResultRow({ title, detail, page, action, itemId, classId, onDone, onAction, onClass }: ResultProps) {
  const open = useCallback(() => {
    if (classId) onClass(classId);
    else if (action) onAction(action, itemId);
    else onDone(page);
  }, [action, itemId, classId, onAction, onClass, onDone, page]);
  return (
    <button className={styles.section__row} type="button" onClick={open}>
      <span><strong>{title}</strong><span className={styles.section__meta}>{detail}</span></span>
    </button>
  );
});

type Props = Pick<ResultProps, 'onDone' | 'onAction' | 'onClass'>;

export const SearchDialog = memo(function SearchDialog({ onDone, onAction, onClass }: Props) {
  const [value, setValue] = useState('');
  const query = useDebounce(value, 200).trim();
  const { plans, assignments, materialCatalog, classes } = useWorkspace();
  const change = useCallback((event: ChangeEvent<HTMLInputElement>) => setValue(event.currentTarget.value), []);
  const results = useMemo(() => {
    if (!query) return searchEntries.slice(0, 5);
    const knownAssignments = new Set(assignments.map(({ id }) => id));
    const items: Result[] = [
      ...searchEntries,
      ...plans.filter(({ id }) => !knownAssignments.has(id)).map((plan): Result => ({
        title: plan.title, detail: [plan.subject, plan.className, plan.description].filter(Boolean).join(' · '),
        page: plan.kind === 'lesson' ? 'materials' : 'tasks',
        ...(plan.kind === 'reminder' ? { action: 'reminder', itemId: plan.id } : {}),
      })),
      ...assignments.map(({ title, subject, className, description }): Result => ({ title,
        detail: [subject, className, description].filter(Boolean).join(' · '), page: 'tasks' })),
      ...materialCatalog.items.filter(({ id }) => !searchEntries.some(({ action }) => action === id))
        .map(({ title, className, subject }): Result => ({ title, detail: [subject, className].filter(Boolean).join(' · '), page: 'materials' })),
      ...classes.map((group): Result => ({ title: group.name, detail: group.note, page: 'classes', classId: group.id })),
    ];
    return items.filter(({ title, detail }) => textMatches(query, `${title} ${detail}`));
  }, [assignments, materialCatalog, classes, plans, query]);

  return (
    <div className={styles.section__form}>
      <VoiceField>
        <input className={styles.section__input} type="search" value={value} onChange={change}
          aria-label="Поиск по разделам и материалам" placeholder="Название, предмет или класс" />
      </VoiceField>
      <div className={styles.section__scroll} aria-live="polite">
        {results.length ? results.map((result) => (
          <ResultRow key={`${result.title}-${result.page}-${result.detail}`} {...result} onDone={onDone} onAction={onAction} onClass={onClass} />
        )) : <p className={styles.section__meta}>Ничего не найдено.</p>}
      </div>
    </div>
  );
});
