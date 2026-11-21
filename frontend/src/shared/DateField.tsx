import { useEffect, useId, useRef, useState } from 'react';
import { DayPicker } from 'react-day-picker';
import { ru } from 'react-day-picker/locale';
import { OutlineIcon } from './OutlineIcon';
import 'react-day-picker/style.css';
import styles from './DateField.module.css';

const display = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

export function parseIsoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return undefined;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function isoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

interface Props {
  label: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  name?: string;
  id?: string;
  placeholder?: string;
  required?: boolean;
  invalid?: boolean;
  describedBy?: string;
}

export function DateField({
  label, value, defaultValue = '', onChange, name, id, placeholder = 'Выберите дату', required, invalid, describedBy,
}: Props) {
  const uid = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [uncontrolled, setUncontrolled] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const current = value ?? uncontrolled;
  const selected = parseIsoDate(current);

  const position = () => {
    const button = trigger.current;
    const popover = panel.current;
    if (!button || !popover) return;
    const rect = button.getBoundingClientRect();
    const width = popover.offsetWidth || 320;
    const height = popover.offsetHeight || 340;
    const below = window.innerHeight - rect.bottom - 12;
    const up = below < height && rect.top > below;
    popover.style.left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)) + 'px';
    popover.style.top = up ? 'auto' : rect.bottom + 6 + 'px';
    popover.style.bottom = up ? window.innerHeight - rect.top + 6 + 'px' : 'auto';
  };

  useEffect(() => {
    const element = panel.current;
    const onToggle = () => {
      const visible = element?.matches(':popover-open') ?? false;
      setOpen(visible);
      if (visible) position();
    };
    element?.addEventListener('toggle', onToggle);
    return () => element?.removeEventListener('toggle', onToggle);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [open]);

  const change = (next: string) => {
    if (value === undefined) setUncontrolled(next);
    onChange?.(next);
  };

  const choose = (date: Date | undefined) => {
    if (!date) return;
    change(isoDate(date));
    panel.current?.hidePopover();
    trigger.current?.focus();
  };

  return (
    <div className={styles.date}>
      <span id={uid + '-label'} className={styles.date__label}>{label}</span>
      {name && <input type="hidden" name={name} value={current} />}
      <button
        ref={trigger}
        id={id}
        type="button"
        className={styles.date__trigger}
        data-control=""
        data-placeholder={!selected || undefined}
        aria-labelledby={uid + '-label'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={uid + '-calendar'}
        aria-required={required || undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onClick={() => {
          const popover = panel.current;
          if (!popover) return;
          if (popover.matches(':popover-open')) popover.hidePopover();
          else popover.showPopover();
        }}
      >
        <OutlineIcon name="calendar" size={18} />
        <span>{selected ? display.format(selected) : placeholder}</span>
      </button>
      <div ref={panel} id={uid + '-calendar'} popover="auto" className={styles.calendar} role="dialog" aria-label={label}>
        <DayPicker
          mode="single"
          required
          selected={selected}
          onSelect={choose}
          locale={ru}
          weekStartsOn={1}
          showOutsideDays
          {...(selected ? { defaultMonth: selected } : {})}
          className={styles.calendar__picker ?? ''}
        />
      </div>
    </div>
  );
}
