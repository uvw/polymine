import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import starlight from "@astrojs/starlight";
import { satteri } from "@astrojs/markdown-satteri";
import { docsForSite } from "./src/markdown/docs-for-site.ts";
import { featurePages } from "./src/featurePages.ts";
import { BASE, REPO, SITE } from "./src/pages.ts";

const card = `${SITE}${BASE}assets/social-preview.png`;
const cardAlt =
  "The Polymine icon with the lines: Squares were just the beginning. Hexagons, kites, florets, and mines. Beside it, a professional game on hexagons.";

export default defineConfig({
  site: SITE,
  base: BASE,
  trailingSlash: "always",
  // Compression drops the line break between text and a link on the next line, which the
  // hand-written pages rely on for the space between them.
  compressHTML: false,
  markdown: {
    processor: satteri({ mdastPlugins: [docsForSite] }),
  },
  vite: {
    // The published Markdown lives in the repository, outside the project root.
    server: { fs: { allow: [".."] } },
    // Every file uses the site's tsconfig. Otherwise a repository file outside site/ gets the app's,
    // which extends a package only the app installs.
    tsconfig: "tsconfig.json",
  },
  integrations: [
    // Starlight would add its own, which lists only Astro pages, and the design diagram is an
    // endpoint.
    sitemap({ customPages: [`${SITE}${BASE}design/`] }),
    starlight({
      title: "Polymine",
      description:
        "Polymine is minesweeper on hexagons, kites, florets, and other tilings, with an assistant that can hint or play the whole game.",
      titleDelimiter: "·",
      favicon: "/assets/icon.svg",
      disable404Route: true,
      markdown: { processedDirs: [".."] },
      social: [{ icon: "github", label: "GitHub", href: REPO }],
      customCss: ["./src/styles/starlight.css"],
      components: {
        Header: "./src/components/starlight/Header.astro",
        Footer: "./src/components/starlight/Footer.astro",
      },
      sidebar: [
        { label: "Download and install", slug: "download" },
        {
          label: "Features",
          items: [
            { label: "Overview", link: "/features/" },
            ...featurePages.map((page) => ({ label: page.title, link: `/features/${page.slug}/` })),
          ],
        },
        { label: "Command line", slug: "cli" },
        { label: "Creating a theme", slug: "creating-a-theme" },
        { label: "What's new", slug: "whats-new" },
      ],
      head: [
        {
          tag: "link",
          attrs: { rel: "icon", href: `${BASE}assets/favicon-32.png`, sizes: "32x32" },
        },
        {
          tag: "link",
          attrs: { rel: "apple-touch-icon", href: `${BASE}assets/apple-touch-icon.png` },
        },
        { tag: "meta", attrs: { property: "og:image", content: card } },
        { tag: "meta", attrs: { property: "og:image:width", content: "1280" } },
        { tag: "meta", attrs: { property: "og:image:height", content: "640" } },
        { tag: "meta", attrs: { property: "og:image:alt", content: cardAlt } },
        { tag: "meta", attrs: { name: "twitter:image", content: card } },
        { tag: "meta", attrs: { name: "twitter:image:alt", content: cardAlt } },
      ],
    }),
  ],
});
