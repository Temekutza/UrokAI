import { ru, type Messages } from "./locales/ru";

export type LocaleCode = "ru";

const dictionaries: Record<string, Messages> = { ru };

function read(dict: Messages, path: string): string | undefined {
  const value = path.split(".").reduce<unknown>((acc, part) => {
    if (acc && typeof acc === "object" && part in acc) {
      return (acc as Record<string, unknown>)[part];
    }
    return undefined;
  }, dict);
  return typeof value === "string" ? value : undefined;
}

export function t(
  path: string,
  vars?: Record<string, string | number>,
  locale: string = "ru",
): string {
  const dict = dictionaries[locale] ?? dictionaries.ru;
  let text = read(dict, path) ?? path;
  if (vars) {
    for (const [key, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${key}}`, String(value));
    }
  }
  return text;
}
