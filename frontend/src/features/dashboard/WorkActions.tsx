import { useState } from 'react';
import { downloadWork, hasAnswers } from './exportWork';
import type { HomeToolCard } from './homeAssistant';
import styles from './Dashboard.module.css';

type Busy = '' | 'plain' | 'answers';

export function WorkActions({ card, onAssign }: { card: HomeToolCard; onAssign: (card: HomeToolCard) => void }) {
  const [busy, setBusy] = useState<Busy>('');
  const [error, setError] = useState('');
  const withKey = hasAnswers(card);

  const download = (withAnswers: boolean) => {
    setBusy(withAnswers ? 'answers' : 'plain');
    setError('');
    downloadWork(card, withAnswers)
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Не удалось скачать файл.'))
      .finally(() => setBusy(''));
  };

  const plainLabel = card.tool === 'presentation' ? 'Скачать .pptx' : card.tool === 'test' ? 'Скачать для учеников' : 'Скачать .docx';

  return (
    <div className={styles.card__share}>
      <button className={styles.card__edit} type="button" disabled={Boolean(busy)} onClick={() => download(false)}>
        {busy === 'plain' ? 'Готовим файл…' : plainLabel}
      </button>
      {card.tool === 'test' && withKey && (
        <button className={styles.card__edit} type="button" disabled={Boolean(busy)} onClick={() => download(true)}>
          {busy === 'answers' ? 'Готовим файл…' : 'Скачать с ответами'}
        </button>
      )}
      <button className={styles.card__action} type="button" onClick={() => onAssign(card)}>
        Выдать ученикам
      </button>
      {error && <p className={styles.card__error} role="alert">{error}</p>}
    </div>
  );
}
