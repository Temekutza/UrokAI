import { OutlineIcon, type OutlineName } from '../../shared/OutlineIcon';
import type { Material, MaterialSort, MaterialType } from './types';
import styles from './MaterialsPage.module.css';

const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const typeLead: Partial<Record<MaterialType, string>> = {
  lesson: 'План урока', presentation: 'Презентация', worksheet: 'Рабочий лист',
  control: 'Контрольная', selfwork: 'Самостоятельная', test: 'Тест',
};
const typeIcon: Partial<Record<MaterialType, OutlineName>> = {
  lesson: 'book', presentation: 'screen', worksheet: 'document',
  control: 'tasks', selfwork: 'layers', test: 'test', cards: 'layers',
};

export const materialLabel = (item: Material) => {
  const lead = typeLead[item.type];
  return lead && !item.title.toLocaleLowerCase('ru').startsWith(lead.toLocaleLowerCase('ru')) ? `${lead}. ${item.title}` : item.title;
};

const materialIcon = (item: Material): OutlineName => typeIcon[item.type] ?? 'file';

interface Props {
  items: readonly Material[];
  view: 'list' | 'grid';
  sort: MaterialSort;
  onSort: (sort: MaterialSort) => void;
  onOpen: (id: string) => void;
  onMenu: (id: string) => void;
  empty: 'search' | 'library';
  onReset: () => void;
  onUpload: () => void;
}

export function MaterialList({ items, view, sort, onSort, onOpen, onMenu, empty, onReset, onUpload }: Props) {
  const status = empty === 'search' ? 'Материалы не найдены.' : 'В библиотеке пока нет материалов.';
  if (!items.length) return <div className={styles.files__empty}>
    <OutlineIcon name={empty === 'search' ? 'search' : 'folder'} size={30} />
    <p role="status">{status}</p>
    <button type="button" onClick={empty === 'search' ? onReset : onUpload}>{empty === 'search' ? 'Сбросить поиск' : 'Загрузить файл'}</button>
  </div>;

  if (view === 'grid') return <ul className={styles.grid}>
    {items.map((item) => <li key={item.id}>
      <button type="button" className={styles.grid__card} onClick={() => onOpen(item.id)}>
        <span className={styles.mark}><OutlineIcon name={materialIcon(item)} size={18} /></span>
        <strong>{materialLabel(item)}</strong>
        <small>{[item.subject, item.className].filter(Boolean).join(' · ') || 'Без предмета'}</small>
      </button>
    </li>)}
  </ul>;

  return <table className={styles.table}>
    <thead><tr>
      <th scope="col">Название</th>
      <th scope="col">Предмет</th>
      <th scope="col">Класс</th>
      <th scope="col"><button type="button" onClick={() => onSort(sort === 'recent' ? 'oldest' : 'recent')}>Дата {sort === 'oldest' ? '↑' : '↓'}</button></th>
      <th scope="col"><span className={styles.table__sr}>Действия</span></th>
    </tr></thead>
    <tbody>{items.map((item) => <tr key={item.id}>
      <td>
        <button type="button" className={styles.table__name} onClick={() => onOpen(item.id)}>
          <span className={styles.mark}><OutlineIcon name={materialIcon(item)} size={18} /></span>
          <strong>{materialLabel(item)}</strong>
        </button>
      </td>
      <td>{item.subject || '—'}</td>
      <td>{item.className || '—'}</td>
      <td><time dateTime={new Date(item.modifiedAt).toISOString()}>{shortDate.format(item.modifiedAt)}</time></td>
      <td><button type="button" className={styles.table__more} aria-label={'Действия для ' + item.title} onClick={() => onMenu(item.id)}><OutlineIcon name="more" size={18} /></button></td>
    </tr>)}</tbody>
  </table>;
}
