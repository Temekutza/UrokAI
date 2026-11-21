import { OutlineIcon } from '../../shared/OutlineIcon';
import { SelectField } from '../../shared/SelectField';
import type { MaterialSort } from './types';
import styles from './MaterialsPage.module.css';

export function MaterialsMasthead({ query, onQuery, sort, onSort, view, onView, onUpload }: {
  query: string;
  onQuery: (value: string) => void;
  sort: MaterialSort;
  onSort: (value: MaterialSort) => void;
  view: 'list' | 'grid';
  onView: (value: 'list' | 'grid') => void;
  onUpload: () => void;
}) {
  return <>
    <header className={styles.masthead}>
      <div className={styles.masthead__copy}>
        <h1>Материалы</h1>
        <p>Ваши учебные разработки и файлы</p>
      </div>
      <button className={styles.masthead__create} type="button" onClick={onUpload}>
        <OutlineIcon name="upload" size={18} />Загрузить материал
      </button>
    </header>
    <div className={styles.toolbar}>
      <div className={styles.search}>
        <OutlineIcon name="search" size={18} />
        <input type="search" aria-label="Найти материал" placeholder="Найти материал..." value={query}
          onChange={(event) => onQuery(event.currentTarget.value)} />
        {query && <button type="button" aria-label="Очистить поиск" onClick={() => onQuery('')}><OutlineIcon name="close" size={18} /></button>}
      </div>
      <div className={styles.sort}>
        <SelectField hideLabel size="sm" label="Сортировка материалов" value={sort}
          leading={<OutlineIcon name="transform" size={16} />}
          onChange={(value) => onSort(value as MaterialSort)}
          options={[{ value: 'recent', label: 'По дате' }, { value: 'oldest', label: 'Сначала старые' }, { value: 'name', label: 'По названию' }]} />
      </div>
      <div className={styles.views} role="group" aria-label="Вид списка">
        <button type="button" aria-pressed={view === 'list'} aria-label="Список" onClick={() => onView('list')}><OutlineIcon name="list" size={18} /></button>
        <button type="button" aria-pressed={view === 'grid'} aria-label="Плитка" onClick={() => onView('grid')}><OutlineIcon name="grid" size={18} /></button>
      </div>
    </div>
  </>;
}
