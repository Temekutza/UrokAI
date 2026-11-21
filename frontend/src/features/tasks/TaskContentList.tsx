import { useEffect, useRef, useState } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import { VoiceField } from '../../shared/VoiceButton';
import { createId } from '../../shared/createId';
import styles from './TaskEditor.module.css';

export interface TaskLine { id: string; text: string }

export const taskLines = (texts: readonly string[]): TaskLine[] => texts.map((text) => ({ id: createId(), text }));

export function TaskContentList({ kind, lines, onChange, error }: {
  kind: 'item' | 'criterion';
  lines: TaskLine[];
  onChange: (lines: TaskLine[]) => void;
  error?: string | undefined;
}) {
  const isItem = kind === 'item';
  const title = isItem ? 'Содержание задания' : 'Критерии оценивания';
  const name = isItem ? 'Задание' : 'Критерий';
  const [actions, setActions] = useState<string>();
  const [dragging, setDragging] = useState<string>();
  const [target, setTarget] = useState<string>();
  const [announce, setAnnounce] = useState('');
  const focusId = useRef<string>(undefined);
  const rowControls = useRef(new Map<string, HTMLTextAreaElement>());
  const actionControls = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    if (focusId.current) {
      rowControls.current.get(focusId.current)?.focus();
      focusId.current = undefined;
    }
  }, [lines]);

  const add = () => {
    const [line] = taskLines(['']);
    if (!line) return;
    focusId.current = line.id;
    onChange([...lines, line]);
  };

  const move = (from: number, to: number, fromMenu = false) => {
    const next = [...lines];
    const [line] = next.splice(from, 1);
    if (!line || to < 0 || to >= lines.length || from === to) return;
    next.splice(to, 0, line);
    onChange(next);
    setAnnounce(name + ' перемещён' + (isItem ? 'о' : '') + ' на позицию ' + (to + 1));
    if (fromMenu) actionControls.current.get(line.id)?.focus();
    setActions(undefined);
  };

  const remove = (index: number) => {
    const next = lines.filter((_, position) => index !== position);
    focusId.current = (next[index] ?? next[index - 1])?.id;
    onChange(next);
    setActions(undefined);
    if (!next.length) document.getElementById('task-add-' + kind)?.focus();
  };

  const endDrag = () => { setDragging(undefined); setTarget(undefined); };

  return (
    <section className={styles.lines} aria-labelledby={'task-' + kind + '-heading'}>
      <h3 id={'task-' + kind + '-heading'}>{title}</h3>
      {lines.length > 0 && <ol className={styles.lines__list}>
        {lines.map((line, index) => (
          <li key={line.id} className={styles.lines__row} data-kind={kind}
            data-dragging={dragging === line.id || undefined} data-drop-target={target === line.id && dragging !== line.id || undefined}
            onDragOver={(event) => {
              if (!dragging) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setTarget(line.id);
            }}
            onDrop={(event) => {
              if (!dragging) return;
              event.preventDefault();
              move(lines.findIndex(({ id }) => id === dragging), index);
              endDrag();
            }}>
            <span className={styles.lines__grip} title="Перетащить строку" aria-hidden="true" draggable
              onDragStart={(event) => {
                event.dataTransfer.setData('text/plain', line.id);
                event.dataTransfer.effectAllowed = 'move';
                setDragging(line.id);
              }} onDragEnd={endDrag}>
              <OutlineIcon name="grip" size={20} />
            </span>
            <div className={styles.lines__text}>
              {isItem && <span aria-hidden="true">{index + 1}.</span>}
              <VoiceField>
                <textarea ref={(node) => { if (node) rowControls.current.set(line.id, node); else rowControls.current.delete(line.id); }}
                  aria-label={name + ' ' + (index + 1)} placeholder={isItem ? 'Введите формулировку задания' : 'Укажите, что нужно проверить'}
                  value={line.text} rows={1} maxLength={isItem ? 4000 : 600}
                  onChange={(event) => {
                    const text = event.currentTarget.value;
                    onChange(lines.map((item) => item.id === line.id ? { ...item, text } : item));
                  }} />
              </VoiceField>
            </div>
            <button ref={(node) => { if (node) actionControls.current.set(line.id, node); else actionControls.current.delete(line.id); }}
              type="button" className={styles.iconButton} aria-label={isItem ? 'Действия с заданием ' + (index + 1) : 'Действия с критерием ' + (index + 1)}
              aria-expanded={actions === line.id} aria-controls={actions === line.id ? 'actions-' + line.id : undefined}
              onClick={() => setActions(actions === line.id ? undefined : line.id)}>
              <OutlineIcon name="more" size={21} />
            </button>
            {actions === line.id && <div id={'actions-' + line.id} className={styles.lines__actions} role="group"
              aria-label={'Изменить порядок или удалить строку ' + (index + 1)}>
              <button type="button" disabled={!index} onClick={() => move(index, index - 1, true)}>Выше</button>
              <button type="button" disabled={index === lines.length - 1} onClick={() => move(index, index + 1, true)}>Ниже</button>
              <button type="button" onClick={() => remove(index)}>Удалить</button>
            </div>}
          </li>
        ))}
      </ol>}
      <button id={'task-add-' + kind} type="button" className={styles.lines__add}
        aria-describedby={error ? 'task-' + kind + '-error' : undefined} onClick={add}>
        <OutlineIcon name="plus" size={22} /> {isItem ? 'Добавить задание' : 'Добавить критерий'}
      </button>
      {error && <small id={'task-' + kind + '-error'} className={styles.editor__error}>{error}</small>}
      <span className={styles.srOnly} role="status">{announce}</span>
    </section>
  );
}

