import { memo, useCallback, useState, type FormEvent } from 'react';
import { requestAssistant, requestDocument, requestPresentation, type AssistantEngine, type AssistantResult, type BuiltPresentation } from '../../shared/backend';
import { saveWorkspace, useWorkspace } from './workspaceStore';
import styles from './sections.module.css';

export const AssistantPage = memo(function AssistantPage({ prompt }: { prompt: string }) {
  const { preferences } = useWorkspace();
  const [engine, setEngine] = useState<AssistantEngine>('ollama');
  const [attachments, setAttachments] = useState<File[]>([]);
  const [result, setResult] = useState<AssistantResult>();
  const [built, setBuilt] = useState<BuiltPresentation>();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState('');

  const submit = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const query = String(form.get('prompt') ?? '').trim();
    if (!query) return;
    if (attachments.some((file) => file.size > 20 * 1024 * 1024)) {
      setFailure('Файл больше 20 МБ.');
      return;
    }
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const buildFile = submitter instanceof HTMLButtonElement && submitter.value === 'file';
    setPending(true);
    setFailure('');
    if (buildFile) {
      if (!attachments.length) {
        setPending(false);
        setFailure('Прикрепите хотя бы один файл.');
        return;
      }
      requestPresentation(query, engine, attachments)
        .then((next) => {
          setBuilt((current) => {
            if (current) URL.revokeObjectURL(current.url);
            return next;
          });
          const link = document.createElement('a');
          link.href = next.url;
          link.download = next.name;
          link.click();
        })
        .catch((error: unknown) => {
          setFailure(error instanceof Error ? error.message : 'Файл сейчас не собрался.');
        })
        .finally(() => setPending(false));
      return;
    }
    const request = attachments.length
      ? requestDocument(query, engine, attachments)
      : requestAssistant(query, engine);
    request
      .then((next) => {
        setResult(next);
        if (preferences.assistantHistory) {
          saveWorkspace((current) => ({ ...current, assistantPrompt: query }));
        }
      })
      .catch((error: unknown) => {
        setResult(undefined);
        setFailure(error instanceof Error ? error.message : 'Модель сейчас не отвечает.');
      })
      .finally(() => setPending(false));
  }, [attachments, engine, preferences.assistantHistory]);

  return (
    <section className={`${styles.section__card} ${styles.section__card_tinted}`}>
      <header className={styles.section__heading}>
        <h2>ИИ-помощник UrokAI</h2>
      </header>
      <p>Запрос уходит в backend и дальше в выбранную модель. Несколько файлов можно собрать в одну презентацию: текст и фото сохраняются, оформление становится цветами кабинета.</p>
      <div className={styles.section__actions} role="group" aria-label="Модель">
        <button type="button" className={engine === 'ollama' ? styles.section__primary : styles.section__secondary}
          aria-pressed={engine === 'ollama'} onClick={() => setEngine('ollama')}>Локальная</button>
        <button type="button" className={engine === 'yandex' ? styles.section__primary : styles.section__secondary}
          aria-pressed={engine === 'yandex'} onClick={() => setEngine('yandex')}>Облачная</button>
      </div>
      <form className={styles.section__form} onSubmit={submit}>
        <label className={styles.section__field} htmlFor="assistant-prompt">Тема или запрос</label>
        <label className={styles.section__secondary} htmlFor="assistant-file">Прикрепить файлы</label>
        <input className={styles.section__input} id="assistant-file" type="file" multiple
          accept=".pdf,.pptx,.docx,.txt,.md,.csv,.jpg,.jpeg,.png,.webp,.gif,.bmp,.tif,.tiff,image/*"
          onChange={(event) => {
            const picked = [...event.currentTarget.files ?? []];
            setAttachments((current) => [...current, ...picked].slice(0, 8));
            event.currentTarget.value = '';
          }} />
        {attachments.length > 0 && (
          <ul className={styles.section__uploadList}>
            {attachments.map((file, index) => (
              <li key={`${file.name}-${file.size}-${index}`}>
                <span>{file.name}</span>
                <button type="button" className={styles.section__secondary} onClick={() => {
                  setAttachments((current) => current.filter((_, item) => item !== index));
                }}>Удалить</button>
              </li>
            ))}
          </ul>
        )}
        <div className={styles.section__compose}>
          <textarea className={styles.section__input} id="assistant-prompt" name="prompt"
            rows={3} maxLength={2000} required defaultValue={prompt}
            placeholder="Например: из старой презентации возьми факты и обнови их" />
          <button className={styles.section__primary} type="submit" value="ask" disabled={pending}>
            {pending ? 'Ждём ответ' : 'Отправить'}
          </button>
          <button className={styles.section__secondary} type="submit" value="file" disabled={pending || !attachments.length}>
            Собрать презентацию
          </button>
        </div>
      </form>
      {failure && <p className={styles.section__error} role="alert">{failure}</p>}
      {built && <p><a href={built.url} download={built.name}>Скачать {built.name}</a></p>}
      {result && (
        <article className={styles.section__result} aria-live="polite">
          <h3>{result.title}</h3>
          {result.text && <p>{result.text}</p>}
          {result.steps.length > 0 && <p>{result.steps.join(' → ')}</p>}
          <ol>{result.items.map((item) => <li key={item}>{item}</li>)}</ol>
        </article>
      )}
    </section>
  );
});
