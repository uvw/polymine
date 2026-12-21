import type { SearchText } from "./pages.ts";

export interface FeaturePage extends SearchText {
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
    searchTitle: "Minesweeper on hexagons, triangles, and other tilings",
    searchDescription:
      "Minesweeper beyond squares: every tiling Polymine plays on, from hexagons to rosettes, with a picture, its neighbor count, and its complexity.",
    description:
      "Every tiling Polymine plays on, from squares to rosettes, with a picture, its neighbor count, and its complexity.",
  },
  {
    slug: "levels",
    title: "Levels and boards",
    searchTitle: "Minesweeper levels and custom boards",
    searchDescription:
      "Polymine's minesweeper levels and their mine densities, board sizes on every tiling, custom boards, the safe first click, and the rules.",
    description:
      "The four levels and their mine densities, board sizes on every tiling, custom boards, the safe first click, and the rules.",
  },
  {
    slug: "assistant",
    title: "The assistant",
    searchTitle: "Minesweeper assistant: hints and a bot",
    searchDescription:
      "A minesweeper assistant that gives hints or plays for you: certain moves, best guesses, what happens when you're idle, and the bot settings.",
    description:
      "Hints, letting the bot play, certain moves and best guesses, what happens when you're idle, and the bot settings.",
  },
  {
    slug: "themes",
    title: "Themes",
    searchTitle: "Minesweeper themes",
    searchDescription:
      "Polymine's built-in minesweeper themes, from frosted glass to code editor color schemes, and how to make your own.",
    description:
      "Every built-in theme, from frosted glass to code editor color schemes, and how to make your own.",
  },
  {
    slug: "statistics",
    title: "Statistics and champions",
    searchTitle: "Minesweeper statistics and champions",
    searchDescription:
      "Minesweeper wins, win rate, and average times per tiling and level, the champions table, players, and which games count.",
    description:
      "Wins, win rate, and average times per tiling and level, the champions table, players, and which games count.",
  },
  {
    slug: "accessibility",
    title: "Accessibility and keys",
    searchTitle: "Minesweeper with a color filter and keyboard play",
    searchDescription:
      "Minesweeper for color-blind, keyboard, and screen reader players: the color filter, color-only counts, every key, zoom, touch, and reduced motion.",
    description:
      "The color filter, color-only counts, every key, keyboard play with a screen reader, zoom, touch, and reduced motion.",
  },
  {
    slug: "languages",
    title: "Languages",
    searchDescription:
      "The languages you can play Polymine minesweeper in, how it picks one, and right-to-left layouts.",
    description: "The languages Polymine speaks, how it picks one, and right-to-left layouts.",
  },
  {
    slug: "command-line",
    title: "Command line and agents",
    searchTitle: "Minesweeper for the terminal and coding agents",
    searchDescription:
      "polymine-cli plays minesweeper from a terminal or a coding agent, prints JSON, and shares your history through a GitHub gist.",
    description:
      "polymine-cli plays from a terminal or a coding agent, prints JSON, and shares your history through a GitHub gist.",
  },
  {
    slug: "saves-and-data",
    title: "Saves, updates, and your data",
    searchDescription:
      "How Polymine saves a minesweeper game, named saves, updates from signed releases, and the folder where your settings and games live.",
    description:
      "The game saves itself, named saves, updates from signed releases, and the folder where your settings and games live.",
  },
];
