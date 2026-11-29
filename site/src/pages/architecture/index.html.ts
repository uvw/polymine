import type { APIRoute } from "astro";
import { readRepoFile } from "../../pages.ts";

/** The architecture overview, served as the self-contained page it already is. */
export const GET: APIRoute = () =>
  new Response(readRepoFile("docs/architecture/overview.html"), {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
