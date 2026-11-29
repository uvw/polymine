import en from "./en.json";

/** The endings a key may take for each plural form, as `Intl.PluralRules` names them. */
export const PLURAL_FORMS = ["zero", "one", "two", "few", "many", "other"] as const;
type PluralForm = (typeof PLURAL_FORMS)[number];
type Base<K extends string> = K extends `${infer B}_${PluralForm}` ? B : K;

/**
 * Every UI string has a key in `en.json`, the baseline locale. A string that
 * counts something has one key per plural form, such as `x_one` and `x_other`,
 * and is looked up by its base, `x`, with a `count` parameter.
 */
export type MessageKey = Base<keyof typeof en>;
export type MessageParams = Record<string, string | number>;

/** The key without its plural ending. */
export function baseKey(key: string): string {
  const cut = key.lastIndexOf("_");
  return cut > 0 && (PLURAL_FORMS as readonly string[]).includes(key.slice(cut + 1))
    ? key.slice(0, cut)
    : key;
}

/** Every `<code>.json` beside this file is a locale. */
const LOCALES: Record<string, Record<string, string>> = import.meta.glob<Record<string, string>>(
  "./*.json",
  { eager: true, import: "default" },
);

/**
 * `text` with its letters accented and padded by about 40%, for spotting
 * strings that skip `t()` and layouts that clip longer languages.
 */
export function pseudo(text: string): string {
  const accented = text.replace(/\{\w+\}|[A-Za-z]/g, (match) =>
    match.length > 1 ? match : (ACCENTS[match] ?? match),
  );
  return `[${accented}${"~".repeat(Math.ceil(text.length * 0.4))}]`;
}

const ACCENTS: Record<string, string> = Object.fromEntries(
  [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((letter, i) => [
    letter,
    [..."åƀçđéƒĝĥîĵķļɱñöþǫŕšţûṽŵẋýžÅƁÇĐÉƑĜĤÎĴĶĻṀÑÖÞǪŔŠŢÛṼŴẊÝŽ"][i] ?? letter,
  ]),
);

// Development builds list the pseudo-locale, `qps-ploc` as Windows names it.
if (import.meta.env.DEV) {
  LOCALES["./qps-ploc.json"] = {
    ...Object.fromEntries(Object.entries(en).map(([key, text]) => [key, pseudo(text)])),
    "language.name": "Pseudo",
  };
}

/** Locale codes that have a message file, such as `en` or `pt-BR`. */
export const LANGUAGES: readonly string[] = Object.keys(LOCALES)
  .map((path) => path.slice(2, -".json".length))
  .sort();

let current = "en";
let messages: Record<string, string> = en;

/**
 * The locale for a `language` setting: the code itself, or for `system` the
 * first of the browser's preferences with a message file, by full tag and then
 * by base language. English when nothing matches.
 */
export function resolveLanguage(
  setting: string,
  preferred: readonly string[] = navigator.languages,
): string {
  const wanted = setting === "system" ? preferred : [setting];
  const find = (code: string) => LANGUAGES.find((l) => l.toLowerCase() === code.toLowerCase());
  for (const tag of wanted) {
    const match = find(tag) ?? find(tag.split("-")[0] ?? "");
    if (match) return match;
  }
  return "en";
}

/**
 * Switches the UI strings to `code`. Keys a locale lacks fall back to
 * English. Strings already on screen keep their language, so this runs
 * before the app mounts, and a change reloads the window.
 */
export function setLanguage(code: string): void {
  current = LANGUAGES.includes(code) ? code : "en";
  messages = { ...en, ...LOCALES[`./${current}.json`] };
  document.documentElement.lang = current;
  document.documentElement.dir = direction(current);
}

/** Scripts written right to left, as `Intl.Locale` names them. */
const RTL_SCRIPTS = new Set(["Adlm", "Arab", "Hebr", "Nkoo", "Rohg", "Syrc", "Thaa"]);

/** Text direction for a locale code, from its likely script. */
export function direction(code: string): "ltr" | "rtl" {
  const script = new Intl.Locale(code).maximize().script;
  return script && RTL_SCRIPTS.has(script) ? "rtl" : "ltr";
}

export function language(): string {
  return current;
}

/** A locale's name for itself, from its own file. */
export function languageName(code: string): string {
  return LOCALES[`./${code}.json`]?.["language.name"] ?? code;
}

const pluralRules = new Map<string, Intl.PluralRules>();
const numberFormats = new Map<string, Intl.NumberFormat>();

function cached<T>(cache: Map<string, T>, code: string, make: (code: string) => T): T {
  let value = cache.get(code);
  if (!value) {
    value = make(code);
    cache.set(code, value);
  }
  return value;
}

/**
 * The text for `key` in `table`. With a `count`, the form `code`'s plural
 * rules name for it, then the `other` form.
 */
export function pick(
  table: Record<string, string>,
  code: string,
  key: string,
  count?: number,
): string | undefined {
  if (count === undefined || key in table) return table[key];
  const form = cached(pluralRules, code, (c) => new Intl.PluralRules(c)).select(count);
  return table[`${key}_${form}`] ?? table[`${key}_other`];
}

/**
 * The UI string for a key the code builds at run time, such as a built-in
 * theme's description, or `undefined` when `en.json` has no such key.
 */
export function maybeT(key: string, params?: MessageParams): string | undefined {
  return key in en ? t(key as MessageKey, params) : undefined;
}

/** The `{name}` placeholders in `text`. */
export function placeholders(text: string): Set<string> {
  return new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? ""));
}

/**
 * Looks up a UI string and fills `{name}` placeholders from `params`. Numbers
 * come out in the UI language's digits and separators, and a `count` picks
 * the plural form.
 */
export function t(key: MessageKey, params?: MessageParams): string {
  const count = typeof params?.count === "number" ? params.count : undefined;
  const template = pick(messages, current, key, count) ?? key;
  if (!params) return template;
  const numbers = cached(numberFormats, current, (c) => new Intl.NumberFormat(c));
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    if (value === undefined) return match;
    return typeof value === "number" ? numbers.format(value) : value;
  });
}
