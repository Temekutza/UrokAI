import { memo, useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { createAssistantResponse } from './createAssistantResponse';
import { saveWorkspace, useWorkspace } from './workspaceStore';
import styles from './sections.module.css';

export const AssistantPage = memo(function AssistantPage({ prompt }: { prompt: string }) {
  const { preferences, assistantPrompt } = useWorkspace();
  const effectivePrompt = prompt || (preferences.assistantHistory ? assistantPrompt : '');
  const [submitted, setSubmitted] = useState<{ source: string; text: string }>();
  const lastQuery = submitted?.source === prompt ? submitted.text : effectivePrompt;
  const result = useMemo(() => lastQuery ? createAssistantResponse(lastQuery) : undefined, [lastQuery]);
  useEffect(() => {
    if (!lastQuery || !preferences.assistantHistory || lastQuery === assistantPrompt) return;
    saveWorkspace((current) => ({ ...current, assistantPrompt: lastQuery }));
  }, [assistantPrompt, lastQuery, preferences.assistantHistory]);

  const submit = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const query = String(form.get('prompt') ?? '').trim();
    if (!query) return;
    setSubmitted({ source: prompt, text: query });
    event.currentTarget.reset();
  }, [prompt]);

  return (
    <section className={`${styles.section__card} ${styles.section__card_tinted}`}>
      <header className={styles.section__heading}>
        <h2>ИИ-помощник UrokAI</h2>
      </header>
      <p>В локальном деморежиме помощник составляет вопросы по готовым шаблонам.</p>
      <form className={styles.section__form} onSubmit={submit}>
        <label className={styles.section__field} htmlFor="assistant-prompt">Тема или запрос</label>
        <div className={styles.section__compose}>
          <textarea className={styles.section__input} id="assistant-prompt" name="prompt"
            rows={2} maxLength={300} required placeholder="Например, создай вопросы по теме «Климат России»" />
          <button className={styles.section__primary} type="submit">
            Отправить
          </button>
        </div>
      </form>
      {result && (
        <article className={styles.section__result} aria-live="polite">
          <h3>{result.title}</h3>
          <p>{lastQuery}</p>
          <ol>{result.items.map((item) => <li key={item}>{item}</li>)}</ol>
        </article>
      )}
    </section>
  );
});
