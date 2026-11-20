import { useEffect, useRef } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { canAdaptMaterial } from './catalog';
import { materialTypes, type Material, type MaterialSort } from './types';
import styles from './MaterialsPage.module.css';

const modifiedDate = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow',
});

export const materialCount = (count: number) => {
  const last = count % 10;
  const teen = count % 100 >= 11 && count % 100 <= 14;
  return count + ' ' + (!teen && last === 1 ? 'материал' : !teen && last >= 2 && last <= 4 ? 'материала' : 'материалов');
};

interface Props {
  title: string;
  items: readonly Material[];
  total: number;
  page: number;
  pageSize: number;
  sort: MaterialSort;
  selected: ReadonlySet<string>;
  onSort: (sort: MaterialSort) => void;
  onPage: (page: number) => void;
  onToggle: (id: string) => void;
  onSelectPage: () => void;
  onOpen: (id: string) => void;
  onMenu: (id: string) => void;
  onAdapt: (id: string) => void;
  onMove: () => void;
  onDelete: () => void;
  onDeselect: () => void;
  empty: 'folder' | 'search' | 'library';
  resetLabel: string;
  onReset: () => void;
  onUpload: () => void;
}

export function MaterialList({ title, items, total, page, pageSize, sort, selected, onSort, onPage, onToggle, onSelectPage,
  onOpen, onMenu, onAdapt, onMove, onDelete, onDeselect, empty, resetLabel, onReset, onUpload }: Props) {
  const selectPage = useRef<HTMLInputElement>(null);
  const pages = Math.ceil(total / pageSize);
  const firstButton = Math.max(1, Math.min(page - 2, pages - 4));
  const allChecked = items.length > 0 && items.every(({ id }) => selected.has(id));
  useEffect(() => { if (selectPage.current) selectPage.current.indeterminate = selected.size > 0 && !allChecked; }, [allChecked, selected]);
  const status = empty === 'folder' ? 'В этой папке пока нет файлов.' : empty === 'search' ? 'Материалы не найдены.' : 'В библиотеке пока нет материалов.';

  return <section className={styles.files} aria-labelledby="materials-files">
    <header className={styles.files__header}>
      <h2 id="materials-files">{title}</h2>
      <div>
        <select className={styles.files__sort} aria-label="Сортировка материалов" value={sort} onChange={(event) => onSort(event.currentTarget.value as MaterialSort)}>
          <option value="recent">Сначала новые</option><option value="oldest">Сначала старые</option><option value="name">По названию</option>
        </select>
        <span role="status">{materialCount(total)}</span>
      </div>
    </header>
    {selected.size > 0 && <div className={styles.files__selection}>
      <strong role="status">Выбрано {selected.size}</strong>
      <button type="button" onClick={onMove}>Переместить</button><button type="button" onClick={onDelete}>Удалить</button>
      <button type="button" onClick={onDeselect}>Снять выбор</button>
    </div>}
    {items.length ? <table className={styles.files__table} role="table" aria-labelledby="materials-files">
      <thead role="rowgroup"><tr role="row">
          <th scope="col" role="columnheader"><label className={styles.files__check}><input ref={selectPage} type="checkbox" checked={allChecked} onChange={onSelectPage} aria-label="Выбрать все материалы на странице" /><span aria-hidden="true">Выбрать страницу</span></label></th>
        <th scope="col" role="columnheader">Название</th><th scope="col" role="columnheader">Тип</th><th scope="col" role="columnheader">Предмет · Класс</th>
        <th scope="col" role="columnheader">Изменено</th><th scope="col" role="columnheader">Действия</th>
      </tr></thead>
      <tbody role="rowgroup">{items.map((item) => <tr key={item.id} role="row" className={styles.files__row} data-selected={selected.has(item.id) || undefined}>
        <td role="cell" className={styles.files__selectionCell}><label className={styles.files__check}>
          <input type="checkbox" checked={selected.has(item.id)} onChange={() => onToggle(item.id)} aria-label={'Выбрать ' + item.title} />
        </label></td>
        <td role="cell" className={styles.files__nameCell}>
          <button type="button" className={styles.files__open} onClick={() => onOpen(item.id)} title={item.title}>
            <span className={styles.fileMark} data-format={item.format} aria-hidden="true">
              {item.format === 'presentation' ? 'P' : item.format === 'document' ? 'W' : item.format === 'spreadsheet' ? 'X' : <OutlineIcon name={item.format} size={21} />}
            </span>
            <span className={styles.files__copy}><strong>{item.title}</strong><span>{item.details || item.file?.name.split('.').pop()?.toUpperCase() || materialTypes[item.type]}</span></span>
          </button>
        </td>
        <td role="cell" className={styles.files__typeCell}><span className={styles.files__type} data-type={item.type}>{materialTypes[item.type]}</span></td>
        <td role="cell" className={styles.files__schoolCell}>{[item.subject, item.className].filter(Boolean).join(' · ') || '—'}</td>
          <td role="cell" className={styles.files__dateCell}><time dateTime={new Date(item.modifiedAt).toISOString()}>{modifiedDate.format(item.modifiedAt).replace(' г.', '')}</time></td>
        <td role="cell" className={styles.files__actionsCell}>
          <div>{canAdaptMaterial(item) && <button type="button" className={styles.files__adapt} onClick={() => onAdapt(item.id)}>Создать на основе</button>}
            <button type="button" className={styles.files__more} onClick={() => onMenu(item.id)} aria-label={'Действия для ' + item.title}>⋯</button></div>
        </td>
      </tr>)}</tbody>
    </table> : <div className={styles.files__empty}>
      <OutlineIcon name={empty === 'search' ? 'search' : 'folder'} size={30} /><p role="status">{status}</p>
      <button type="button" onClick={empty === 'search' ? onReset : onUpload}>{empty === 'search' ? resetLabel : 'Загрузить файл'}</button>
    </div>}
    {total > 0 && <footer className={styles.files__footer}>
      <span>Показано {(page - 1) * pageSize + 1}{items.length > 1 && '–' + Math.min(page * pageSize, total)} из {total} {total === 1 ? 'материала' : 'материалов'}</span>
      {pages > 1 && <nav aria-label="Страницы материалов">
        <button type="button" disabled={page === 1} aria-label="Предыдущая страница" onClick={() => onPage(page - 1)}><OutlineIcon name="chevronLeft" size={18} /></button>
        {Array.from({ length: Math.min(pages, 5) }, (_, index) => firstButton + index).map((number) => <button type="button" key={number}
          aria-label={'Страница ' + number} aria-current={number === page ? 'page' : undefined} onClick={() => onPage(number)}>{number}</button>)}
        <button type="button" disabled={page === pages} aria-label="Следующая страница" onClick={() => onPage(page + 1)}><OutlineIcon name="chevron" size={18} /></button>
      </nav>}
    </footer>}
  </section>;
}
