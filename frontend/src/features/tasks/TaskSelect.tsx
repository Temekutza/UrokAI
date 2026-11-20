import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { OutlineIcon } from '../../shared/OutlineIcon';
import styles from './TaskSelect.module.css';

export interface TaskOption<Value extends string = string> {
  value: Value;
  label: string;
  group?: string;
}

interface Props<Value extends string> {
  label: string;
  value: Value;
  options: readonly TaskOption<Value>[];
  onChange: (value: Value) => void;
  placeholder?: string;
  error?: string | undefined;
  inline?: boolean;
  required?: boolean;
  id?: string;
}

export function TaskSelect<Value extends string>({
  label, value, options, onChange, placeholder = 'Выберите вариант', error, inline, required, id,
}: Props<Value>) {
  const uid = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const search = useRef({ text: '', at: 0 });
  const selected = options.findIndex((option) => option.value === value);

  useEffect(() => {
    const element = list.current;
    const onToggle = () => setOpen(element?.matches(':popover-open') ?? false);
    element?.addEventListener('toggle', onToggle);
    return () => element?.removeEventListener('toggle', onToggle);
  }, []);

  const position = () => {
    if (!trigger.current || !list.current) return;
    const rect = trigger.current.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const up = below < 240 && above > below;
    const width = Math.min(Math.max(rect.width, 218), window.innerWidth - 24);
    Object.assign(list.current.style, {
      width: width + 'px',
      left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)) + 'px',
      top: up ? 'auto' : rect.bottom + 6 + 'px',
      bottom: up ? window.innerHeight - rect.top + 6 + 'px' : 'auto',
      maxHeight: Math.max(0, Math.min(296, up ? above : below)) + 'px',
    });
  };

  useEffect(() => {
    if (!open) return;
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const show = (index: number) => {
    if (!options.length) return;
    search.current.text = '';
    setActive(index);
    position();
    list.current?.showPopover();
    setOpen(true);
  };

  const hide = () => {
    list.current?.hidePopover();
    setOpen(false);
  };

  const choose = (index: number) => {
    const option = options[index];
    if (option) onChange(option.value);
    hide();
    trigger.current?.focus({ preventScroll: true });
  };

  const handleKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const { key } = event;
    if (key === 'Tab') { if (open) hide(); return; }
    if (key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      hide();
      return;
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (open) choose(active);
      else show(Math.max(selected, 0));
      return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
      event.preventDefault();
      const last = options.length - 1;
      const next = key === 'Home' ? 0 : key === 'End' ? last : key === 'ArrowDown' ? Math.min(last, active + 1) : Math.max(0, active - 1);
      if (open) setActive(next);
      else show(key === 'Home' ? 0 : key === 'End' ? last : selected >= 0 ? selected : key === 'ArrowDown' ? 0 : last);
      return;
    }
    if (key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey || !options.length) return;
    const now = Date.now();
    const char = key.toLocaleLowerCase('ru');
    const query = now - search.current.at < 650 ? search.current.text + char : char;
    const match = (text: string) => options.findIndex((item) => item.label.toLocaleLowerCase('ru').startsWith(text));
    const index = match(query);
    const next = index < 0 ? match(char) : index;
    if (next >= 0) {
      event.preventDefault();
      if (open) setActive(next);
      else show(next);
    }
    search.current = { text: index < 0 ? char : query, at: now };
  };

  const renderOption = (option: TaskOption<Value>, index: number) => (
    <div key={option.value} id={uid + '-option-' + index} role="option" aria-selected={index === selected}
      data-active={index === active} className={styles.select__option}
      onMouseDown={(event) => event.preventDefault()} onClick={() => choose(index)}>
      <span>{option.label}</span>
      {index === selected && <OutlineIcon name="tick" size={15} />}
    </div>
  );

  return (
    <div className={styles.select} data-inline={inline || undefined}>
      <span id={uid + '-label'} className={styles.select__label}>{label}</span>
      <button ref={trigger} id={id} type="button" role="combobox" aria-labelledby={uid + '-label'}
        aria-controls={uid + '-list'} aria-expanded={open} aria-required={required || undefined}
        aria-invalid={!!error || undefined} aria-describedby={error ? uid + '-error' : undefined}
        aria-activedescendant={open && options[active] ? uid + '-option-' + active : undefined}
        className={styles.select__trigger} data-placeholder={selected < 0 || undefined} disabled={!options.length}
        onKeyDown={handleKey} onClick={() => open ? hide() : show(Math.max(selected, 0))}>
        <span>{options[selected]?.label ?? placeholder}</span><OutlineIcon name="down" size={17} />
      </button>
      <div ref={list} id={uid + '-list'} popover="auto" role="listbox" aria-labelledby={uid + '-label'} className={styles.select__list}>
        {options.map((option, index) => {
          if (!option.group) return renderOption(option, index);
          if (options[index - 1]?.group === option.group) return null;
          return <div key={option.group} role="group" aria-label={option.group} className={styles.select__group}>
            <div className={styles.select__groupLabel} aria-hidden="true">{option.group}</div>
            {options.map((entry, position) => entry.group === option.group ? renderOption(entry, position) : null)}
          </div>;
        })}
      </div>
      {error && <small id={uid + '-error'} className={styles.select__error}>{error}</small>}
    </div>
  );
}

