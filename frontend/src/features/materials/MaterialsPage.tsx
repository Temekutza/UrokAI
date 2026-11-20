import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { OutlineIcon, type OutlineName } from '../../shared/OutlineIcon';
import { useWorkspace } from '../sections/workspaceStore';
import { emptyMaterialFilters, findMaterials, type MaterialFilters } from './catalog';
import { commitMaterialCatalog } from './catalogStorage';
import { MaterialDialog, type MaterialDialogState, type MaterialFeedback } from './MaterialDialog';
import { MaterialList } from './MaterialList';
import { MaterialsMasthead } from './MaterialsMasthead';
import { materialTypes, type DidacticType, type Material, type MaterialSort } from './types';
import styles from './MaterialsPage.module.css';

const MaterialComposer = lazy(async () => ({ default: (await import('./MaterialComposer')).MaterialComposer }));
const pageSize = 8;
const emptySelection: ReadonlySet<string> = new Set();

function Filter({ label, icon, value, onChange, children, action }: {
  label: string; icon: OutlineName; value: string; onChange: (value: string) => void; children: ReactNode; action?: ReactNode;
}) {
  return <div className={styles.filters__field}>
    <OutlineIcon name={icon} size={24} />
    <label className={styles.filters__label}><span>{label}</span><select value={value} onChange={(event) => onChange(event.target.value)}>{children}</select></label>
    {action}
  </div>;
}

export function MaterialsPage({ onUseInTask, classroomName, initialType }: {
  onUseInTask: (material: Material) => void;
  classroomName: string;
  initialType: DidacticType | '';
}) {
  const { materialCatalog: catalog, classes } = useWorkspace();
  const [storage, setStorage] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<MaterialFilters>({ ...emptyMaterialFilters, className: classroomName, type: initialType });
  const [sort, setSort] = useState<MaterialSort>('recent');
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState<ReadonlySet<string>>(emptySelection);
  const [dialog, setDialog] = useState<MaterialDialogState | null>(null);
  const [adapt, setAdapt] = useState<{ intent: 'source' | 'topic'; id?: string }>();
  const [feedback, setFeedback] = useState<MaterialFeedback>();
  const undoing = useRef(false);
  const [undoBusy, setUndoBusy] = useState(false);
  const filtered = useMemo(() => findMaterials(catalog, filters, query, sort), [catalog, filters, query, sort]);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)));
  const items = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selected = new Set(items.map(({ id }) => id).filter((id) => selection.has(id)));
  const folder = catalog.folders.find(({ id }) => id === filters.folder);
  const schoolClasses = [...classes].sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true }));
  const subjects = [...new Set(catalog.items.flatMap(({ subject }) => subject ? [subject] : []))].sort((a, b) => a.localeCompare(b, 'ru'));
  const hasFilters = Object.values(filters).some(Boolean);

  useEffect(() => {
    let mounted = true;
    void commitMaterialCatalog().then(() => { if (mounted) setStorage('ready'); }, () => { if (mounted) setStorage('error'); });
    return () => { mounted = false; };
  }, [retry]);

  const resetSelection = () => { setSelection(emptySelection); setPage(1); };
  const filter = <K extends keyof MaterialFilters>(key: K, value: MaterialFilters[K]) => {
    setFilters((current) => ({ ...current, [key]: value }));
    resetSelection();
  };
  const search = (value: string) => { setQuery(value); resetSelection(); };
  const reset = () => {
    if (hasFilters) { setFilters(emptyMaterialFilters); resetSelection(); }
    else search('');
  };
  const openUpload = () => setDialog({ kind: 'upload' });
  const showFeedback = (value: MaterialFeedback) => { setFeedback(value); setSelection(emptySelection); };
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
    <MaterialsMasthead query={query} onQuery={search} onUpload={openUpload} onCreate={() => setAdapt({ intent: 'topic' })} />
    <div className={styles.filters} role="group" aria-label="Фильтры материалов">
      <Filter label="Тип материала" icon="tasks" value={filters.type} onChange={(value) => filter('type', value as MaterialFilters['type'])}>
        <option value="">Все типы</option>{Object.entries(materialTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </Filter>
      <Filter label="Класс" icon="users" value={filters.className} onChange={(value) => filter('className', value)}>
        <option value="">Все классы</option><option value="-">Без класса</option>{schoolClasses.map(({ id, name }) => <option key={id}>{name}</option>)}
      </Filter>
      <Filter label="Предмет" icon="book" value={filters.subject} onChange={(value) => filter('subject', value)}>
        <option value="">Все предметы</option>{subjects.map((name) => <option key={name}>{name}</option>)}
      </Filter>
      <Filter label="Папка" icon="folder" value={filters.folder} onChange={(value) => filter('folder', value)}
        action={<button className={styles.filters__folderButton} type="button" onClick={() => setDialog({ kind: 'folders' })} aria-label="Управление папками" title="Управление папками">⋯</button>}>
        <option value="">Все папки</option><option value="-">Без папки</option>
        {catalog.folders.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </Filter>
    </div>
    {storage === 'loading' ? <p role="status">Открываем библиотеку…</p> : storage === 'error' ? <div className={styles.files__empty}>
      <p role="alert">Не удалось открыть библиотеку на этом устройстве.</p>
      <button type="button" onClick={() => { setStorage('loading'); setRetry((current) => current + 1); }}>Повторить</button>
    </div> : <MaterialList title={folder?.name ?? (filters.folder === '-' ? 'Без папки' : 'Все материалы')}
      items={items} total={filtered.length} page={currentPage} pageSize={pageSize} sort={sort} selected={selected}
      onSort={(value) => { setSort(value); resetSelection(); }} onPage={(value) => { setPage(value); setSelection(emptySelection); }}
      onToggle={(id) => setSelection((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
      })}
      onSelectPage={() => setSelection(selected.size === items.length ? emptySelection : new Set(items.map(({ id }) => id)))}
      onOpen={(id) => setDialog({ kind: 'details', id })} onMenu={(id) => setDialog({ kind: 'actions', id })}
      onAdapt={(id) => setAdapt({ intent: 'source', id })}
      onMove={() => setDialog({ kind: 'move', ids: [...selected] })} onDelete={() => setDialog({ kind: 'delete', ids: [...selected] })}
      onDeselect={() => setSelection(emptySelection)}
      empty={query.trim() || filters.type || filters.className || filters.subject ? 'search' : filters.folder ? 'folder' : 'library'}
      resetLabel={hasFilters ? 'Сбросить фильтры' : 'Очистить поиск'} onReset={reset} onUpload={openUpload} />}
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
