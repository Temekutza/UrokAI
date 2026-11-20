import { useEffect, useState } from 'react';
import type { Material } from './types';
import styles from './MaterialsPage.module.css';

function AttachmentPreview({ file }: { file: File }) {
  const [text, setText] = useState<string>();
  const [url, setUrl] = useState<string>();
  const [error, setError] = useState(false);
  const pdf = /\.pdf$/iu.test(file.name);
  const plainText = file.type === 'text/plain' || /\.txt$/iu.test(file.name);
  useEffect(() => {
    if (pdf) {
      const href = URL.createObjectURL(new Blob([file], { type: 'application/pdf' }));
      setUrl(href);
      return () => URL.revokeObjectURL(href);
    }
    if (!plainText) return;
    let active = true;
    void file.slice(0, 200_000).text().then((value) => {
      if (active) setText(value + (file.size > 200_000 ? '\n\nДля просмотра остального текста скачайте файл.' : ''));
    }, () => { if (active) setError(true); });
    return () => { active = false; };
  }, [file, pdf, plainText]);
  if (pdf && url) return <object className={styles.modal__file} data={url} type="application/pdf" aria-label="Предпросмотр PDF">
    <p>Браузер не показывает PDF. Скачайте файл для просмотра.</p>
  </object>;
  if (error) return <p role="alert">Не удалось прочитать файл. Скачайте его для просмотра.</p>;
  if (plainText && text !== undefined) return <div className={styles.modal__preview}>{text}</div>;
  if (pdf || plainText) return <p role="status">Открываем предпросмотр…</p>;
  return <p>Чтобы просмотреть содержимое, скачайте исходный файл.</p>;
}

export function MaterialPreview({ item }: { item: Material }) {
  if (item.content) return <div className={styles.modal__preview}>
    {item.content.notice && <p>{item.content.notice}</p>}
    {item.content.sections.map((section, index) => <section key={index}>
      <h3>{section.title}</h3><ol>{section.items.map((value, itemIndex) => <li key={itemIndex}>{value}</li>)}</ol>
    </section>)}
  </div>;
  return <>{item.description && <p>{item.description}</p>}
    {item.file && <AttachmentPreview key={item.id + item.modifiedAt} file={item.file} />}</>;
}
