import { SelectField, type SelectOption } from '../../shared/SelectField';

export function CabinetSelect({ label, value, onChange, options, visibleLabel = false, align = 'start', fit = false, maskBlank = false }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  visibleLabel?: boolean;
  align?: 'start' | 'end';
  fit?: boolean;
  maskBlank?: boolean;
}) {
  return <SelectField label={label} placeholder={label} value={value} onChange={onChange} options={options} hideLabel={!visibleLabel} align={align} fit={fit} maskBlank={maskBlank} />;
}
