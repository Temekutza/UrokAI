import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import * as Select from '@radix-ui/react-select';
import { OutlineIcon } from './OutlineIcon';
import styles from './SelectField.module.css';

const emptyValue = '__empty__';

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
  group?: string;
  disabled?: boolean;
}

interface Props {
  label: string;
  options: readonly SelectOption[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  name?: string;
  id?: string;
  error?: string;
  describedBy?: string | undefined;
  required?: boolean;
  disabled?: boolean;
  hideLabel?: boolean;
  prefix?: string;
  leading?: ReactNode;
  variant?: 'field' | 'inline' | 'quiet' | 'ghost' | 'pill';
  size?: 'sm' | 'md' | 'lg';
  start?: boolean;
  invalid?: boolean;
  align?: 'start' | 'end';
  side?: 'top' | 'bottom';
  fit?: boolean;
  maskBlank?: boolean;
}

const itemValue = (value: string) => value === '' ? emptyValue : value;
const fromItem = (value: string) => value === emptyValue ? '' : value;

export function SelectField({
  label, options, value, defaultValue = '', onChange, placeholder = 'Выберите', name, id, error, describedBy,
  required, disabled, hideLabel, prefix, leading, variant = 'field', size = 'md', start, invalid,
  align = 'start', side = 'bottom', fit = false, maskBlank = false,
}: Props) {
  const anchor = useRef<HTMLDivElement>(null);
  const errorId = useId();
  const [container, setContainer] = useState<HTMLElement | undefined>(undefined);
  const [uncontrolled, setUncontrolled] = useState(defaultValue);
  const current = value ?? uncontrolled;
  const noChoice = options.length === 0;
  const blankMasked = maskBlank && current === '';
  const selected = options.find((option) => option.value === current);
  const shown = blankMasked ? placeholder : selected?.label ?? placeholder;
  const described = [describedBy, error ? errorId : ''].filter(Boolean).join(' ') || undefined;
  const radixValue = current === '' ? (options.some((option) => option.value === '') ? emptyValue : '') : current;
  const groups: { label?: string; options: SelectOption[] }[] = [];
  for (const option of options) {
    const last = groups.at(-1);
    if (last && last.label === option.group) last.options.push(option);
    else groups.push({ ...(option.group ? { label: option.group } : {}), options: [option] });
  }

  useLayoutEffect(() => {
    setContainer(anchor.current?.closest('dialog') ?? document.body);
  }, []);

  const change = (next: string) => {
    const resolved = fromItem(next);
    if (value === undefined) setUncontrolled(resolved);
    onChange?.(resolved);
  };

  return (
    <div ref={anchor} className={styles.select} data-variant={variant} data-size={size} data-fit={fit || undefined}>
      {variant !== 'quiet' && variant !== 'pill' && !hideLabel && <span id={(id ?? name ?? label) + '-label'} className={styles.select__label}>{label}</span>}
      {name && <input type="hidden" name={name} value={current} />}
      <Select.Root value={radixValue} onValueChange={change} disabled={disabled || noChoice} required={required && !noChoice}>
        <Select.Trigger
          id={id}
          className={styles.select__trigger}
          data-control=""
          data-field={name}
          data-start={start || undefined}
          data-placeholder={!blankMasked && !selected || undefined}
          aria-label={hideLabel || variant === 'quiet' || variant === 'pill' ? label : undefined}
          aria-labelledby={!hideLabel && variant !== 'quiet' && variant !== 'pill' ? (id ?? name ?? label) + '-label' : undefined}
          aria-invalid={invalid || !!error || undefined}
          aria-describedby={described}
        >
          {leading}
          {variant === 'quiet' && <span className={styles.select__stack}><span className={styles.select__caption}>{label}</span>{!blankMasked && <span className={styles.select__value}>{selected?.label ?? placeholder}</span>}</span>}
          {variant !== 'quiet' && <>
            {prefix && <span className={styles.select__prefix}>{prefix}</span>}
            <span className={styles.select__value}>{shown}</span>
          </>}
          <Select.Icon className={styles.select__icon}><OutlineIcon name="down" size={variant === 'pill' || size === 'sm' ? 14 : 17} /></Select.Icon>
        </Select.Trigger>
        {!noChoice && <Select.Portal container={container}>
          <Select.Content className={styles.select__list} data-variant={variant} position="popper" side={side} sideOffset={6} align={align} collisionPadding={12}>
            <Select.Viewport>
              {groups.map((group) => (
                <Select.Group key={group.label ?? 'options'} className={group.label ? styles.select__group : undefined}>
                  {group.label && <Select.Label className={styles.select__groupLabel}>{group.label}</Select.Label>}
                  {group.options.map((option) => (
                    <Select.Item key={itemValue(option.value)} value={itemValue(option.value)} disabled={option.disabled} className={styles.select__option}>
                      <Select.ItemText>{option.label}</Select.ItemText>
                      <span className={styles.select__optionEnd}>
                        {option.hint && <span className={styles.select__hint}>{option.hint}</span>}
                        <Select.ItemIndicator className={styles.select__check}><OutlineIcon name="tick" size={15} /></Select.ItemIndicator>
                      </span>
                    </Select.Item>
                  ))}
                </Select.Group>
              ))}
            </Select.Viewport>
          </Select.Content>
        </Select.Portal>}
      </Select.Root>
      {error && <small id={errorId} className={styles.select__error}>{error}</small>}
    </div>
  );
}
