import { setAssistantEngine, useAssistantEngine } from './engine';
import styles from './EngineSwitch.module.css';

export function EngineSwitch() {
  const engine = useAssistantEngine();
  return (
    <div className={styles.switch} role="group" aria-label="Модель">
      <button type="button" aria-pressed={engine === 'ollama'} onClick={() => setAssistantEngine('ollama')}>
        Локальная
      </button>
      <button type="button" aria-pressed={engine === 'yandex'} onClick={() => setAssistantEngine('yandex')}>
        Облачная
      </button>
    </div>
  );
}
