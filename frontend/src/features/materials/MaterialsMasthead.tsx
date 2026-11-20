import { OutlineIcon } from '../../shared/OutlineIcon';
import styles from './MaterialsPage.module.css';

export function MaterialsMasthead({ query, onQuery, onUpload, onCreate }: {
  query: string;
  onQuery: (value: string) => void;
  onUpload: () => void;
  onCreate: () => void;
}) {
  return <>
    <header className={styles.masthead}>
      <div className={styles.masthead__copy}>
        <h1>Материалы</h1><p>Уроки, презентации, рабочие листы и другие материалы</p>
      </div>
      <div className={styles.masthead__actions}>
        <button type="button" className={styles.masthead__upload} onClick={onUpload}><OutlineIcon name="upload" size={22} />Загрузить файл</button>
        <button type="button" className={styles.masthead__create} onClick={onCreate}><OutlineIcon name="plus" size={22} />Создать материал</button>
      </div>
    </header>
    <div className={styles.search}>
      <OutlineIcon name="search" size={22} />
      <input type="search" aria-label="Найти материал" placeholder="Найти материал…" value={query}
        onChange={(event) => onQuery(event.currentTarget.value)} />
      {query && <button type="button" aria-label="Очистить поиск" onClick={() => onQuery('')}><OutlineIcon name="close" size={18} /></button>}
    </div>
  </>;
}
