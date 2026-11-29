import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";

export const SITE = "https://uvw.github.io";
export const BASE = "/polymine/";
export const REPO = "https://github.com/uvw/polymine";
export const LATEST_RELEASE = `${REPO}/releases/latest`;
export const HOMEBREW = "brew install --cask uvw/tap/polymine";

// Found from the working directory, which Astro sets to site/, since the built pages run from
// site/dist/ and import.meta.url would point there.
export const repoRoot = resolve(process.cwd(), "..");
if (!existsSync(join(repoRoot, "site", "astro.config.mjs"))) {
  throw new Error(`Run the site's scripts from site/, not ${process.cwd()}`);
}

/** Reads a repository file, given its path from the repository root. */
export function readRepoFile(path: string): string {
  return readFileSync(join(repoRoot, path), "utf8");
}

/**
 * The version the site names. The Pages workflow passes the latest published
 * release's, so the site never names a version whose files aren't up yet: a
 * merged release pull request bumps the manifest about half an hour before the
 * release is published. Local and CI builds, which publish nothing, fall back
 * to the manifest.
 */
export const version: string =
  process.env.POLYMINE_RELEASE_VERSION ||
  JSON.parse(readRepoFile(".github/release-please-manifest.json"))["."];

/** A number docs/design.md states once, such as the tiling count. */
function designCount(pattern: RegExp, what: string): number {
  const match = readRepoFile("docs/design.md").match(pattern);
  if (!match) throw new Error(`docs/design.md no longer states the ${what}`);
  return Number(match[1]);
}

export const tilingCount = designCount(/Polymine has (\d+) tilings/, "tiling count");
export const themeCount = designCount(/Polymine has (\d+) built-in themes/, "built-in theme count");

export interface DocPage {
  /** The page's path under the base, without slashes. */
  slug: string;
  /** Replaces the title taken from the file's first heading. */
  title?: string;
  description: string;
  /** Publishes only these `##` sections of the file, in this order. */
  sections?: string[];
  /** Markdown shown above the file's own text. */
  intro?: string;
  /** Replaces each VERSION in the file with the released version, as the release workflow does. */
  versioned?: boolean;
  /** Drops the changelog entries above the released version's. */
  releasedOnly?: boolean;
}

/**
 * The repository files the site publishes, by path from the repository root.
 * Any other link from these files into the repository goes to GitHub.
 */
export const docPages: Record<string, DocPage> = {
  ".github/release-body.md": {
    slug: "download",
    title: "Download and install",
    description:
      "Download Polymine for Windows or macOS, install it with Homebrew, and open the unsigned build on first launch.",
    intro: `Get the files from the [latest release](${LATEST_RELEASE}). Polymine ${version} is the current version.`,
    versioned: true,
  },
  "README.md": {
    slug: "features",
    title: "Features",
    description:
      "Polymine's tilings, levels, assistant, statistics, themes, color filter, keyboard play, and command line, with every key and where your data lives.",
    sections: ["Features", "Keys", "Themes", "Command line", "Your data"],
  },
  "docs/CLI.md": {
    slug: "cli",
    title: "Command line",
    description:
      "polymine-cli plays Polymine from a terminal or a coding agent and prints JSON: its commands, instances, gist sync, output contract, and exit codes.",
  },
  "docs/themes/creating-a-theme.md": {
    slug: "creating-a-theme",
    description:
      "Make a Polymine theme: a folder with a theme.css of CSS variables. A minimal theme, a built-in one to copy, and every variable.",
  },
  "CHANGELOG.md": {
    slug: "whats-new",
    title: "What's new",
    description: "What changed in each Polymine release.",
    releasedOnly: true,
  },
};

/** The site path of a published file, or undefined for any other file. */
export function pageUrl(path: string): string | undefined {
  const page = docPages[path];
  return page && `${BASE}${page.slug}/`;
}

/** The page title of a published file: its title in docPages, or its first heading. */
export function pageTitle(path: string): string {
  const page = docPages[path];
  if (!page) throw new Error(`The site doesn't publish ${path}`);
  if (page.title) return page.title;
  return readRepoFile(path).match(/^# (.+)$/m)?.[1] ?? page.slug;
}

/** The anchor GitHub and the site give a heading. */
export function headingSlug(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}
