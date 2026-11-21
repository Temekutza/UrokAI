import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { OutlineIcon, type OutlineName } from '../../shared/OutlineIcon';
import { useWorkspace } from '../sections/workspaceStore';
import { emptyMaterialFilters, findMaterials, type MaterialFilters } from './catalog';
import { commitMaterialCatalog } from './catalogStorage';
import { MaterialDialog, type MaterialDialogState, type MaterialFeedback } from './MaterialDialog';
import { MaterialList } from './MaterialList';
import { MaterialsMasthead } from './MaterialsMasthead';
import type { Material, MaterialSort, MaterialType } from './types';
import styles from './MaterialsPage.module.css';

const MaterialComposer = lazy(async () => ({ default: (await import('./MaterialComposer')).MaterialComposer }));
const pageSize = 12;
const lectureTypes = ['presentation', 'lesson', 'worksheet'] as const satisfies readonly MaterialType[];
const methodTypes = ['control', 'selfwork', 'test'] as const satisfies readonly MaterialType[];
const namedGroups = [...lectureTypes, ...methodTypes] as const;
type LibraryGroup = 'all' | (typeof namedGroups)[number] | 'other';
const librarySections: readonly { id: string; label: string; items: readonly { id: LibraryGroup; label: string; icon: OutlineName }[] }[] = [
  {
    id: 'lecture',
    label: 'Лекционные',
    items: [
      { id: 'presentation', label: 'Презентации', icon: 'screen' },
      { id: 'lesson', label: 'План урока', icon: 'book' },
      { id: 'worksheet', label: 'Рабочие листы', icon: 'document' },
    ],
  },
  {
    id: 'method',
    label: 'Методические',
    items: [
      { id: 'control', label: 'Контрольные', icon: 'tasks' },
      { id: 'selfwork', label: 'Самостоятельные', icon: 'layers' },
      { id: 'test', label: 'Тесты', icon: 'test' },
    ],
  },
];
const sectionOf = (item: Pick<Material, 'type' | 'title' | 'use'>): LibraryGroup => {
  if (item.type === 'control' || (item.type === 'test' && /контрол/iu.test(item.title))) return 'control';
  if (item.type === 'selfwork' || (item.type === 'worksheet' && item.use === 'independent')) return 'selfwork';
  if (item.type === 'presentation' || item.type === 'lesson' || item.type === 'worksheet' || item.type === 'test') return item.type;
  return 'other';
};
const inGroup = (item: Pick<Material, 'type' | 'title' | 'use'>, group: LibraryGroup) => group === 'all' || sectionOf(item) === group;
const libraryGroup = (type: MaterialType | ''): LibraryGroup =>
  namedGroups.find((name) => name === type) ?? 'all';

export function MaterialsPage({ onUseInTask, initialType }: {
  onUseInTask: (material: Material) => void;
  classroomName: string;
  initialType: MaterialType | '';
}) {
  const { materialCatalog: catalog, classes } = useWorkspace();
  const [storage, setStorage] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<MaterialFilters>({
    ...emptyMaterialFilters,
    type: initialType === 'worksheet' || initialType === 'test' ? initialType : '',
  });
  const [sort, setSort] = useState<MaterialSort>('recent');
  const [group, setGroup] = useState<LibraryGroup>(libraryGroup(initialType));
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<MaterialDialogState | null>(null);
  const [adapt, setAdapt] = useState<{ intent: 'source' | 'topic'; id?: string }>();
  const [feedback, setFeedback] = useState<MaterialFeedback>();
  const undoing = useRef(false);
  const [undoBusy, setUndoBusy] = useState(false);
  const visibleItems = useMemo(() => catalog.items.filter((item) => inGroup(item, group)), [catalog.items, group]);
  const filtered = useMemo(() => findMaterials({ ...catalog, items: visibleItems }, { ...filters, type: '' }, query, sort), [catalog, visibleItems, filters, query, sort]);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const items = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const schoolClasses = classes;

  useEffect(() => {
    let mounted = true;
    void commitMaterialCatalog().then(() => { if (mounted) setStorage('ready'); }, () => { if (mounted) setStorage('error'); });
    return () => { mounted = false; };
  }, [retry]);

  const filter = <K extends keyof MaterialFilters>(key: K, value: MaterialFilters[K]) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };
  const search = (value: string) => { setQuery(value); setPage(1); };
  const reset = () => { setQuery(''); setGroup('all'); setFilters(emptyMaterialFilters); setPage(1); };
  const openUpload = () => setDialog({ kind: 'upload' });
  const showFeedback = (value: MaterialFeedback) => setFeedback(value);
  const undo = async () => {
    if (!feedback?.undo || undoing.current) return;
    undoing.current = true;
    setUndoBusy(true);
    try {
      await commitMaterialCatalog(feedback.undo);
      setFeedback({ text: 'Действие отменено.' });
    } catch (cause) {
      setFeedback({ text: cause instanceof Error ? cause.message : 'Не удалось отменить действие.', undo: feedback.undo });
    } finally {
      undoing.current = false;
      setUndoBusy(false);
    }
  };

  return <div className={styles.materials}>
    <MaterialsMasthead query={query} onQuery={search} sort={sort} onSort={(value) => { setSort(value); setPage(1); }} view={view} onView={setView} onUpload={openUpload} />
    {storage === 'loading' ? <p role="status">Открываем библиотеку…</p> : storage === 'error' ? <div className={styles.files__empty}>
      <p role="alert">Не удалось открыть библиотеку на этом устройстве.</p>
      <button type="button" onClick={() => { setStorage('loading'); setRetry((current) => current + 1); }}>Повторить</button>
    </div> : <div className={styles.library}>
      <nav className={styles.library__nav} aria-label="Разделы материалов">
        <button type="button" aria-current={group === 'all' ? 'page' : undefined} onClick={() => { setGroup('all'); setPage(1); }}>
          <OutlineIcon name="folder" size={18} />
          <span>Все материалы</span>
          <b>{catalog.items.length}</b>
        </button>
        {librarySections.map((section) => (
          <div key={section.id} className={styles.library__section}>
            <p className={styles.library__heading}>{section.label}</p>
            {section.items.map(({ id, label, icon }) => (
              <button key={id} type="button" aria-current={group === id ? 'page' : undefined} onClick={() => { setGroup(id); setPage(1); }}>
                <OutlineIcon name={icon} size={18} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        ))}
        <button type="button" aria-current={group === 'other' ? 'page' : undefined} onClick={() => { setGroup('other'); setPage(1); }}>
          <OutlineIcon name="grid" size={18} />
          <span>Другое</span>
        </button>
      </nav>
      <MaterialList items={items} view={view} sort={sort} onSort={(value) => { setSort(value); setPage(1); }}
        onOpen={(id) => setDialog({ kind: 'details', id })} onMenu={(id) => setDialog({ kind: 'actions', id })}
        empty={query.trim() || group !== 'all' ? 'search' : 'library'} onReset={reset} onUpload={openUpload} />
    </div>}
    {feedback && <div className={styles.feedback}>
      <span role="status">{feedback.text}</span>
      {feedback.undo && <button type="button" disabled={undoBusy} onClick={() => void undo()}>Отменить</button>}
      <button type="button" disabled={undoBusy} onClick={() => setFeedback(undefined)}>Закрыть</button>
    </div>}
    {dialog && <MaterialDialog dialog={dialog} catalog={catalog} classes={schoolClasses} folderId={filters.folder}
      onOpen={setDialog} onClose={() => setDialog(null)} onAdapt={(id) => setAdapt({ intent: 'source', id })}
      onUseInTask={onUseInTask} onFolder={(id) => filter('folder', id)} onUploaded={() => {
        search('');
        setFilters({ ...emptyMaterialFilters, folder: filters.folder });
        setSort('recent');
      }} onFeedback={showFeedback} />}
    {adapt && <Suspense fallback={<p role="status">Открываем редактор…</p>}>
      <MaterialComposer materialId={adapt.id} intent={adapt.intent} onClose={() => setAdapt(undefined)} onSaved={(id) => {
        search('');
        setFilters(emptyMaterialFilters);
        setSort('recent');
        setFeedback({ text: 'Материал сохранён.' });
        setAdapt(undefined);
        setDialog({ kind: 'details', id });
      }} />
    </Suspense>}
  </div>;
}
