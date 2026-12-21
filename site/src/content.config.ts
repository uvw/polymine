import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { defineCollection } from "astro:content";
import type { Loader } from "astro/loaders";
import { z } from "astro/zod";
import { docsSchema } from "@astrojs/starlight/schema";
import {
  type DocPage,
  README_SECTIONS,
  docPages,
  frontmatter,
  headingSlug,
  pageTitle,
  readRepoFile,
  repoRoot,
  version,
} from "./pages.ts";

/** The `##` sections of a Markdown file, by heading, each with its heading line. */
function sectionsOf(source: string): Map<string, string> {
  const sections = new Map<string, string>();
  for (const section of source.split(/^(?=## )/m).slice(1)) {
    const heading = section.slice(3, section.indexOf("\n")).trim();
    sections.set(heading, section);
  }
  return sections;
}

/** The Markdown a published file becomes on the site. */
function pageSource(path: string, page: DocPage): string {
  let source = readRepoFile(path);
  if (page.versioned) source = source.replaceAll("VERSION", version);
  if (page.releasedOnly) {
    const released = source.indexOf(`\n## [${version}]`);
    if (released === -1) throw new Error(`${path} has no entry for ${version}`);
    source = source.slice(0, source.indexOf("\n## ")) + source.slice(released);
  }
  return page.intro ? `${page.intro}\n\n${source}` : source;
}

/**
 * Loads the published repository files, which have no frontmatter, and adds
 * each one's title and description. Rendering with each file's own URL lets
 * docs-for-site.ts rewrite its links.
 */
function repoDocs(): Loader {
  return {
    name: "polymine-repo-docs",
    async load({ store, parseData, renderMarkdown, generateDigest, watcher }) {
      const sync = async () => {
        store.clear();
        for (const [path, page] of Object.entries(docPages)) {
          const body = pageSource(path, page);
          const data = await parseData({
            id: page.slug,
            data: frontmatter({ ...page, title: pageTitle(path) }),
          });
          const fileURL = pathToFileURL(join(repoRoot, path));
          const rendered = await renderMarkdown(body, { fileURL });
          store.set({ id: page.slug, data, body, rendered, digest: generateDigest(body) });
        }
      };
      await sync();
      const files = Object.keys(docPages).map((path) => join(repoRoot, path));
      for (const file of files) watcher?.add(file);
      watcher?.on("change", (changed) => {
        if (files.includes(changed)) void sync();
      });
    },
  };
}

/**
 * Loads the README sections the feature pages show, by heading slug, without
 * their headings: each page gives the section its own.
 */
function readmeSections(): Loader {
  return {
    name: "polymine-readme-sections",
    async load({ store, renderMarkdown, generateDigest, watcher }) {
      const file = join(repoRoot, "README.md");
      const sync = async () => {
        const sections = sectionsOf(readRepoFile("README.md"));
        store.clear();
        for (const heading of Object.keys(README_SECTIONS)) {
          const section = sections.get(heading);
          if (!section) throw new Error(`README.md has no "## ${heading}" section`);
          const body = section.slice(section.indexOf("\n") + 1).trim();
          const rendered = await renderMarkdown(body, { fileURL: pathToFileURL(file) });
          const id = headingSlug(heading);
          store.set({ id, data: { heading }, body, rendered, digest: generateDigest(body) });
        }
      };
      await sync();
      watcher?.add(file);
      watcher?.on("change", (changed) => {
        if (changed === file) void sync();
      });
    },
  };
}

export const collections = {
  docs: defineCollection({ loader: repoDocs(), schema: docsSchema() }),
  readme: defineCollection({
    loader: readmeSections(),
    schema: z.object({ heading: z.string() }),
  }),
};
