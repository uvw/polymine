import { readdirSync } from "node:fs";
import { join } from "node:path";
import { readRepoFile, repoRoot, themeCount, tilingCount } from "./pages.ts";

type LevelId = "beginner" | "amateur" | "professional" | "crazy";

interface Board {
  cols: number;
  rows: number;
  mines: number;
}

/** What `crates/polymine-core/examples/site_data.rs` writes from the engine. */
interface CoreData {
  sides: { min: number; max: number };
  levels: { id: LevelId; density: number }[];
  tilings: {
    id: string;
    complexity: number;
    neighbors: number[];
    presets: Record<LevelId, Board>;
  }[];
}

export const core: CoreData = JSON.parse(readRepoFile("site/src/generated/core.json"));

const english: Record<string, string> = JSON.parse(readRepoFile("ui/src/lib/i18n/en.json"));

/** A string from the app's English text, which names levels, tilings, and settings. */
export function en(key: string): string {
  const text = english[key];
  if (text === undefined) throw new Error(`en.json has no "${key}"`);
  return text;
}

/** The rows of the first Markdown table under a heading in docs/design.md. */
function designTable(heading: string): string[][] {
  const design = readRepoFile("docs/design.md");
  const start = design.indexOf(`\n${heading}\n`);
  if (start === -1) throw new Error(`docs/design.md has no "${heading}"`);
  const lines = design.slice(start).split("\n");
  const first = lines.findIndex((line) => line.startsWith("|"));
  const rows = [];
  for (const line of lines.slice(first + 2)) {
    if (!line.startsWith("|")) break;
    rows.push(
      line
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim()),
    );
  }
  return rows;
}

export interface TilingInfo {
  id: string;
  name: string;
  cells: string;
  neighbors: number[];
  complexity: number;
  winRate: string;
  presets: Record<LevelId, Board>;
  svg: string;
}

/**
 * Every tiling, in the engine's order: names and cell shapes from docs/design.md's
 * tiling table, numbers and pictures from the engine.
 */
export const tilings: TilingInfo[] = core.tilings.map((tiling) => {
  const row = designTable("### Tilings as data").find(
    ([, id]) => id?.replaceAll("`", "") === tiling.id,
  );
  if (!row) throw new Error(`docs/design.md's tiling table has no ${tiling.id}`);
  const [, , cells, , complexity, winRate] = row;
  if (Number(complexity) !== tiling.complexity) {
    throw new Error(
      `docs/design.md rates ${tiling.id} ${complexity}, the engine ${tiling.complexity}`,
    );
  }
  return {
    id: tiling.id,
    name: en(`tiling.${tiling.id}`),
    cells: cells ?? "",
    neighbors: tiling.neighbors,
    complexity: tiling.complexity,
    winRate: winRate ?? "",
    presets: tiling.presets,
    svg: readRepoFile(`site/src/generated/tilings/${tiling.id}.svg`),
  };
});
if (tilings.length !== tilingCount) {
  throw new Error(
    `The engine has ${tilings.length} tilings and docs/design.md says ${tilingCount}`,
  );
}

/** "8", "9 or 12", or "6 to 12". */
export function neighborText(counts: number[]): string {
  if (counts.length === 1) return String(counts[0]);
  if (counts.length === 2) return `${counts[0]} or ${counts[1]}`;
  return `${counts[0]} to ${counts.at(-1)}`;
}

export interface ThemeInfo {
  id: string;
  name: string;
  description: string;
  author: string;
}

/** The string literals in a `const NAME = [ ... ];` array in builtin.ts. */
function builtinList(source: string, name: string): string[] {
  const match = source.match(new RegExp(`export const ${name}[^=]*=\\s*\\[([\\s\\S]*?)\\];`));
  if (!match?.[1]) throw new Error(`builtin.ts has no ${name}`);
  return [...match[1].matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1] ?? "");
}

function themeHeader(id: string): ThemeInfo {
  const css = readRepoFile(`ui/src/themes/${id}/theme.css`);
  const field = (key: string) => css.match(new RegExp(`^ \\* ${key}: (.+)$`, "m"))?.[1]?.trim();
  const name = field("Name");
  if (!name) throw new Error(`ui/src/themes/${id}/theme.css has no Name`);
  return { id, name, description: field("Description") ?? "", author: field("Author") ?? "" };
}

/**
 * The built-in themes in the order Settings lists them: Polymine's own, then
 * the code editor schemes, each dark one before its light partner. Experimental
 * themes stay out, as they do in release builds.
 */
export const themes = (() => {
  const source = readRepoFile("ui/src/lib/themes/builtin.ts");
  const experimental = new Set(builtinList(source, "EXPERIMENTAL_THEMES"));
  const editor = builtinList(source, "EDITOR_COLUMNS");
  const own = builtinList(source, "BUILT_IN_ORDER");
  const folders = readdirSync(join(repoRoot, "ui/src/themes"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !experimental.has(entry.name))
    .map((entry) => entry.name);
  const listed = [...own, ...editor];
  const missing = folders.filter((id) => !listed.includes(id));
  if (missing.length > 0 || listed.length !== themeCount) {
    throw new Error(
      `builtin.ts lists ${listed.length} themes and docs/design.md says ${themeCount}; unlisted: ${missing.join(", ")}`,
    );
  }
  return { own: own.map(themeHeader), editor: editor.map(themeHeader) };
})();

export interface LanguageInfo {
  code: string;
  /** The language's name in itself, from its file's `language.name`. */
  name: string;
  /** Its English name. */
  english: string;
}

/** Every language file in ui/src/lib/i18n, English first, then by English name. */
export const languages: LanguageInfo[] = (() => {
  const dir = "ui/src/lib/i18n";
  const display = new Intl.DisplayNames(["en"], { type: "language" });
  return readdirSync(join(repoRoot, dir))
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const code = file.slice(0, -".json".length);
      const strings: Record<string, string> = JSON.parse(readRepoFile(`${dir}/${file}`));
      const name = strings["language.name"];
      if (!name) throw new Error(`${dir}/${file} has no language.name`);
      return { code, name, english: display.of(code) ?? code };
    })
    .sort((a, b) =>
      a.code === "en" ? -1 : b.code === "en" ? 1 : a.english.localeCompare(b.english, "en"),
    );
})();

/** A share as a whole percentage, such as 13%. */
export function percent(share: number): string {
  return `${Math.round(share * 100)}%`;
}
