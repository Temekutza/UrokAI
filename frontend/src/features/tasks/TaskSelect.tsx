import { SelectField, type SelectOption } from '../../shared/SelectField';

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
  const choose = (next: string) => {
    const option = options.find((item) => item.value === next);
    if (option) onChange(option.value);
  };
  return (
    <SelectField
      label={label}
      value={value}
      options={options}
      onChange={choose}
      placeholder={placeholder}
      {...(id ? { id } : {})}
      {...(error ? { error } : {})}
      {...(required ? { required } : {})}
      variant={inline ? 'inline' : 'field'}
    />
  );
}

export type { SelectOption };
