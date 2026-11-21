import { useEffect, useState } from 'react';
import type { Material, MaterialAsset } from './types';
import styles from './MaterialsPage.module.css';

function RemotePreview({ asset }: { asset: MaterialAsset }) {
  const pdf = asset.mediaType === 'application/pdf' || /\.pdf$/iu.test(asset.name);
  const image = asset.mediaType.startsWith('image/') || /\.(?:jpe?g|png|webp|gif)$/iu.test(asset.name);
  if (pdf) return <object className={styles.modal__file} data={asset.url} type="application/pdf" aria-label={'Предпросмотр ' + asset.name}>
    <p>Браузер не показывает PDF. Скачайте файл для просмотра.</p>
  </object>;
  if (image) return <img className={styles.modal__image} src={asset.url} alt={asset.name} style={{ imageOrientation: 'from-image' }} />;
  return <p>Чтобы просмотреть «{asset.name}», скачайте исходный файл.</p>;
}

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

const statusText = {
  scanned: 'Текст не извлечён: это скан или страница без текстового слоя. По содержимому создать новый материал нельзя.',
  deferred: 'Текст не извлекался: старый формат сохранён без конвертации и без запуска макросов.',
  failed: 'Файл сохранён, но разобрать его не удалось.',
  empty: 'В документе не найден текст.',
  none: '',
  extracted: '',
} as const;

export function MaterialPreview({ item }: { item: Material }) {
  const primary = item.assets?.find((asset) => asset.role === 'primary_document') ?? item.assets?.[0];
  const rest = item.assets?.filter((asset) => asset !== primary) ?? [];
  if (item.content) return <div className={styles.modal__preview}>
    {item.content.notice && <p>{item.content.notice}</p>}
    {item.content.sections.map((section, index) => <section key={index}>
      <h3>{section.title}</h3><ol>{section.items.map((value, itemIndex) => <li key={itemIndex}>{value}</li>)}</ol>
    </section>)}
  </div>;
  return <>
    {item.description && <p>{item.description}</p>}
    {item.textStatus && statusText[item.textStatus] && <p>{statusText[item.textStatus]}</p>}
    {primary && <RemotePreview asset={primary} />}
    {!!primary?.width && !!primary.height && <p>{primary.width}×{primary.height}</p>}
    {rest.length > 0 && <ul className={styles.modal__assets}>{rest.map((asset) => <li key={asset.id}>
      <a href={asset.url + '?download=1'}>{asset.name}</a>
      {asset.width && asset.height ? ` · ${asset.width}×${asset.height}` : ''}
    </li>)}</ul>}
    {item.file && !item.assets?.length && <AttachmentPreview key={item.id + item.modifiedAt} file={item.file} />}
  </>;
}
