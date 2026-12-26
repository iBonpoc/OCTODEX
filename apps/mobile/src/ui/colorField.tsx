import { SelectField } from "./selectField";
import type { IconKey } from "./primitives";
import type { FieldBinding } from "./requiredForm";
import type { PickerItem } from "./pickerSheet";

/** one colour of a palette: its name always beside its sample (rule 2, 3rd exception) */
export interface ColorChoice<K extends string> {
  key: K;
  label: string;
  /** the sample; none — the name alone (a company's own colour without a sample) */
  hex?: string;
  /** «no colour» («Unpainted»): a struck-through ring instead of a sample */
  none?: boolean;
  /** «As the other part», «Unpainted»: their own group first */
  top?: boolean;
  /** an answer that is not a colour («Решим позже»): its icon */
  mark?: IconKey;
}

/** the palette as list rows — a sample and a name in each (the list of `ColorField` and the «all colours» list of `ArcColorPicker`) */
export function colorItems<K extends string>(colors: ColorChoice<K>[]): PickerItem<K>[] {
  return colors.map((x) => ({ key: x.key, label: x.label, top: x.top, ...(x.hex ? { leading: { swatch: x.hex } } : x.none ? { leading: { none: true } } : x.mark ? { leading: { mark: x.mark } } : {}) }));
}

/**
 * The one colour field (DS §9б.6, founder 23.11.2026: one colour field for every part of a module): the field shows the sample and the
 * name with «›»; the tap opens the list — the special ones first as their own group, then the palette, a sample and a name in each
 * row, a check at the chosen one. Samples of a colour are drawn only here (CLAUDE.md rule 2, 3rd exception; the guard
 * `selectRules.test.ts` keeps `{ swatch: … }` in this file).
 */
export function ColorField<K extends string>({
  label,
  value,
  colors,
  onChange,
  placeholder,
  error,
  labelOnBorder,
  field,
  testID,
}: {
  /** a required field of a form (`useRequiredForm().field(id)`) */
  field?: FieldBinding;
  label: string;
  value: K | null | undefined;
  colors: ColorChoice<K>[];
  onChange: (k: K) => void;
  placeholder?: string;
  error?: string;
  labelOnBorder?: boolean;
  testID?: string;
}) {
  const items = colorItems(colors);
  return <SelectField label={label} value={value} items={items} onChange={onChange} placeholder={placeholder} error={error} labelOnBorder={labelOnBorder} field={field} testID={testID} />;
}
