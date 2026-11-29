import { describe, expect, it } from "vitest";
import en from "./en.json";
import {
  LANGUAGES,
  PLURAL_FORMS,
  baseKey,
  direction,
  language,
  languageName,
  pick,
  placeholders,
  pseudo,
  resolveLanguage,
  setLanguage,
  t,
} from "./index";

describe("languages", () => {
  it("picks the first preferred language it has, by full tag and then by base", () => {
    expect(resolveLanguage("system", ["xx-YY", "en-GB"])).toBe("en");
    expect(resolveLanguage("system", ["xx"])).toBe("en");
    expect(resolveLanguage("en")).toBe("en");
    expect(resolveLanguage("xx")).toBe("en");
  });

  it("falls back to English for unknown codes and names each language", () => {
    setLanguage("xx");
    expect(language()).toBe("en");
    expect(document.documentElement.lang).toBe("en");
    expect(languageName("en")).toBe("English");
    expect(LANGUAGES).toContain("en");
  });

  it("sets the text direction from the locale's script", () => {
    setLanguage("en");
    expect(document.documentElement.dir).toBe("ltr");
    expect(direction("ar")).toBe("rtl");
    expect(direction("he-IL")).toBe("rtl");
    expect(direction("fa")).toBe("rtl");
    expect(direction("pt-BR")).toBe("ltr");
  });
});

const locales = Object.entries(
  import.meta.glob<Record<string, string>>("./*.json", { import: "default", eager: true }),
)
  .map(([path, table]) => [path.slice(2, -".json".length), table] as const)
  .filter(([code]) => code !== "en")
  // The pseudo-locale development builds add, so the checks always run.
  .concat([["qps-ploc", Object.fromEntries(Object.entries(en).map(([k, v]) => [k, pseudo(v)]))]]);
const englishBases = new Set(Object.keys(en).map(baseKey));
/** English text per base key, with plural groups joined. */
const englishText = new Map<string, string>();
for (const [key, text] of Object.entries(en)) {
  englishText.set(baseKey(key), `${englishText.get(baseKey(key)) ?? ""} ${text}`);
}

describe("locales", () => {
  it.each(locales)("%s uses only keys English has", (code, table) => {
    for (const key of Object.keys(table)) {
      expect(englishBases.has(baseKey(key)), `${code}: ${key}`).toBe(true);
    }
  });

  it.each(locales)("%s translates every English string", (code, table) => {
    const bases = new Set(Object.keys(table).map(baseKey));
    for (const base of englishBases) expect(bases.has(base), `${code}: ${base}`).toBe(true);
  });

  it.each(locales)("%s keeps each string's placeholders", (code, table) => {
    for (const [key, text] of Object.entries(table)) {
      const english = placeholders(englishText.get(baseKey(key)) ?? "");
      // A plural form may spell out its number, as "one theme" does.
      const own = placeholders(text);
      english.delete("count");
      own.delete("count");
      expect([...own].sort(), `${code}: ${key}`).toEqual([...english].sort());
    }
  });

  it.each(locales)("%s has every plural form its language uses", (code, table) => {
    const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
    const plural = [...englishBases].filter((base) => `${base}_other` in en);
    for (const base of plural) {
      for (const form of forms)
        expect(`${base}_${form}` in table, `${code}: ${base}_${form}`).toBe(true);
    }
  });

  it.each(locales)("%s has no empty strings", (code, table) => {
    for (const [key, text] of Object.entries(table))
      expect(text.trim(), `${code}: ${key}`).not.toBe("");
  });
});

describe("plurals", () => {
  it("gives English its one and other forms", () => {
    setLanguage("en");
    expect(t("settings.themesSearch", { count: 1 })).toBe("Search 1 theme");
    expect(t("settings.themesSearch", { count: 31 })).toBe("Search 31 themes");
    expect(t("a11y.cellMines", { row: 1, col: 2, count: 1 })).toBe(
      "Row 1, column 2: one mine nearby",
    );
  });

  it("picks the form a language's rules name, and falls back to other", () => {
    const table = { x_one: "one", x_few: "few", x_many: "many", x_other: "other" };
    expect(pick(table, "ru", "x", 1)).toBe("one");
    expect(pick(table, "ru", "x", 3)).toBe("few");
    expect(pick(table, "ru", "x", 5)).toBe("many");
    expect(pick(table, "ru", "x", 1.5)).toBe("other");
    expect(pick({ x_other: "other" }, "ja", "x", 1)).toBe("other");
    expect(pick({ x: "plain" }, "en", "x", 1)).toBe("plain");
    expect(pick({ x: "plain" }, "en", "x")).toBe("plain");
  });

  it("lists the forms keys may end in", () => {
    expect(PLURAL_FORMS).toEqual(["zero", "one", "two", "few", "many", "other"]);
    expect(baseKey("a11y.cellMines_few")).toBe("a11y.cellMines");
    expect(baseKey("over.won")).toBe("over.won");
  });
});

describe("pseudo-locale", () => {
  it("accents letters, pads the text, and keeps placeholders", () => {
    const text = pseudo("Search {count} themes");
    expect(text).toMatch(/^\[.*\]$/);
    expect(text).toContain("{count}");
    expect(text.length).toBeGreaterThan("Search {count} themes".length * 1.3);
    expect(text.replace(/\{\w+\}/g, "")).not.toMatch(/[a-z]{2}/);
  });
});

describe("t", () => {
  it("fills placeholders and leaves unknown ones alone", () => {
    expect(t("over.won", { time: "12.00 s" })).toBe("Cleared in 12.00 s");
    expect(t("over.won")).toBe("Cleared in {time}");
  });

  it("writes numbers in the UI language's digits and separators", () => {
    setLanguage("en");
    expect(t("settings.themesSearch", { count: 1234 })).toBe("Search 1,234 themes");
    expect(t("settings.newPlayer", { n: 2 })).toBe("Player 2");
  });

  it("has no empty strings", () => {
    for (const [key, value] of Object.entries(en)) {
      expect(value.trim(), key).not.toBe("");
    }
  });
});

const sources = import.meta.glob<string>(
  ["../../**/*.svelte", "../../**/*.ts", "!../../**/*.test.ts"],
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
);

/** Markup outside scripts, styles, comments, and `{...}` expressions. */
function markup(source: string): string {
  let text = source
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  for (let previous = ""; previous !== text;) {
    previous = text;
    text = text.replace(/\{[^{}]*\}/g, "");
  }
  return text;
}

describe("UI strings", () => {
  it("come from t(), never from literal text in components", () => {
    for (const [file, source] of Object.entries(sources)) {
      if (!file.endsWith(".svelte")) continue;
      const html = markup(source);
      const texts = [...html.matchAll(/>([^<>]+)</g)].map((m) => (m[1] ?? "").trim());
      const attributes = [
        ...html.matchAll(/\b(?:title|aria-label|aria-roledescription|placeholder|alt)="([^"]*)"/g),
      ].map((m) => m[1] ?? "");
      for (const literal of [...texts, ...attributes]) {
        expect(literal, file).not.toMatch(/[A-Za-z]{2,}/);
      }
    }
  });

  it("use keys that exist in en.json", () => {
    const keys = englishBases;
    for (const [file, source] of Object.entries(sources)) {
      for (const [, key] of source.matchAll(/\bt\("([\w.]+)"/g)) {
        expect(keys.has(key ?? ""), `${file}: ${key}`).toBe(true);
      }
    }
  });
});
