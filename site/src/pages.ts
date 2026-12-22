import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import process from "node:process";

export const SITE = "https://uvw.github.io";
export const BASE = "/polymine/";
export const REPO = "https://github.com/uvw/polymine";
export const LATEST_RELEASE = `${REPO}/releases/latest`;
export const STORE_PAGE = "https://apps.microsoft.com/detail/9P3TJGWF07BF";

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

/** A file of the release the site names, such as `Polymine_VERSION_x64-setup.exe`. */
export function releaseFile(name: string): string {
  return `${REPO}/releases/download/v${version}/${name.replaceAll("VERSION", version)}`;
}

/** What a page tells search engines, where the page's own heading would say too little. */
export interface SearchText {
  /** Replaces the page's title in the browser tab and in search results. The heading stays. */
  searchTitle?: string;
  /** Replaces the page's description for search engines. The cards keep the shorter one. */
  searchDescription?: string;
}

/** Starlight's frontmatter for a page: its heading, and what search engines read. */
export function frontmatter(page: SearchText & { title: string; description: string }) {
  const { title, searchTitle } = page;
  const tabTitle = searchTitle?.includes("Polymine") ? searchTitle : `${searchTitle} · Polymine`;
  return {
    title,
    description: page.searchDescription ?? page.description,
    head: searchTitle
      ? [
          { tag: "title" as const, content: tabTitle },
          { tag: "meta" as const, attrs: { property: "og:title", content: searchTitle } },
        ]
      : [],
  };
}

export interface DocPage extends SearchText {
  /** The page's path under the base, without slashes. */
  slug: string;
  /** Replaces the title taken from the file's first heading. */
  title?: string;
  description: string;
  /** Markdown shown above the file's own text. */
  intro?: string;
  /** Replaces each VERSION in the file with the released version, as the release workflow does. */
  versioned?: boolean;
  /** Drops the changelog entries above the released version's. */
  releasedOnly?: boolean;
  /** Only the footer links to the page, not the home page's Docs. */
  footerOnly?: boolean;
}

/**
 * The repository files the site publishes, by path from the repository root.
 * Any other link from these files into the repository goes to GitHub.
 */
export const docPages: Record<string, DocPage> = {
  ".github/release-body.md": {
    slug: "download",
    title: "Download and install",
    searchTitle: "Download Polymine minesweeper",
    searchDescription:
      "Download Polymine, free minesweeper on hexagons, kites, and other tilings, from GitHub or the Microsoft Store, and open the unsigned build on first launch.",
    description:
      "Download and install Polymine, from the release files, the Microsoft Store, or Homebrew, and open the unsigned build on first launch.",
    intro: `Get the files from the [latest release](${LATEST_RELEASE}). Polymine ${version} is the current version.`,
    versioned: true,
  },
  "docs/CLI.md": {
    slug: "cli",
    title: "Command line",
    searchTitle: "polymine-cli, the minesweeper command line",
    searchDescription:
      "polymine-cli plays minesweeper from a terminal or a coding agent and prints JSON: its commands, instances, gist sync, output contract, and exit codes.",
    description:
      "polymine-cli plays Polymine from a terminal or a coding agent and prints JSON: its commands, instances, gist sync, output contract, and exit codes.",
  },
  "docs/themes/creating-a-theme.md": {
    slug: "creating-a-theme",
    searchTitle: "Creating a minesweeper theme",
    description:
      "Make a Polymine theme: a folder with a theme.css of CSS variables. A minimal theme, a built-in one to copy, and every variable.",
  },
  "CHANGELOG.md": {
    slug: "whats-new",
    title: "What's new",
    description: "What changed in each Polymine release.",
    searchDescription:
      "What changed in each release of Polymine, free minesweeper on hexagons, kites, and other tilings.",
    releasedOnly: true,
  },
  "docs/privacy.md": {
    slug: "privacy",
    description:
      "What Polymine, a minesweeper game, stores on your computer, when it goes online, and how to delete your data.",
    footerOnly: true,
  },
};

/** The README sections the feature pages show, each with the page that shows it. */
export const README_SECTIONS: Record<string, string> = {
  Keys: "accessibility",
  "Your data": "saves-and-data",
  "Command line": "command-line",
};

/** Every file the site renders Markdown from, whole or in sections. */
export const renderedFiles = [...Object.keys(docPages), "README.md"];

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
