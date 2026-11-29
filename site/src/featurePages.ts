export interface FeaturePage {
  /** The page's path under `features/`. */
  slug: string;
  title: string;
  /** The meta description, and the line on the overview's card. */
  description: string;
}

/** The feature pages, in the order the overview and the sidebar list them. */
export const featurePages: FeaturePage[] = [
  {
    slug: "tilings",
    title: "Tilings",
    description:
      "Every tiling Polymine plays on, from squares to rosettes, with a picture, its neighbor count, and its complexity.",
  },
  {
    slug: "levels",
    title: "Levels and boards",
    description:
      "The four levels and their mine densities, board sizes on every tiling, custom boards, the safe first click, and the rules.",
  },
  {
    slug: "assistant",
    title: "The assistant",
    description:
      "Hints, letting the bot play, certain moves and best guesses, what happens when you're idle, and the bot settings.",
  },
  {
    slug: "themes",
    title: "Themes",
    description:
      "Every built-in theme, from frosted glass to code editor color schemes, and how to make your own.",
  },
  {
    slug: "statistics",
    title: "Statistics and champions",
    description:
      "Wins, win rate, and average times per tiling and level, the champions table, players, and which games count.",
  },
  {
    slug: "accessibility",
    title: "Accessibility and keys",
    description:
      "The color filter, color-only counts, every key, keyboard play with a screen reader, zoom, touch, and reduced motion.",
  },
  {
    slug: "languages",
    title: "Languages",
    description: "The languages Polymine speaks, how it picks one, and right-to-left layouts.",
  },
  {
    slug: "command-line",
    title: "Command line and agents",
    description:
      "polymine-cli plays from a terminal or a coding agent, prints JSON, and shares your history through a GitHub gist.",
  },
  {
    slug: "saves-and-data",
    title: "Saves, updates, and your data",
    description:
      "The game saves itself, named saves, updates from signed releases, and the folder where your settings and games live.",
  },
];
