import type { ErrorReply } from "./bindings";
import { t } from "./i18n";
import type { ThemeProblemView } from "./themes/types";

/** Whether `error` is what a failed app command throws. */
export function isErrorReply(error: unknown): error is ErrorReply {
  if (typeof error !== "object" || error === null) return false;
  const value = error as Record<string, unknown>;
  return (
    typeof value.code === "string" &&
    typeof value.detail === "string" &&
    typeof value.params === "object" &&
    value.params !== null
  );
}

/**
 * A failed command's error as a sentence in the UI language. The English
 * detail goes to the log, where the console's warnings land.
 */
export function errorText(error: unknown): string {
  if (!isErrorReply(error)) return t("error.generic", { message: String(error) });
  console.warn(error.detail);
  return t(`error.code.${error.code}`, error.params);
}

/** The kinds of content a theme file is refused for, as the shell names them. */
export const REFUSALS = [
  "url",
  "import",
  "backslash",
  "variableCall",
  "doctype",
  "entity",
  "script",
  "foreignObject",
  "javascriptLink",
  "processingInstruction",
  "xmlBase",
  "animatedLink",
  "imageSet",
] as const;
type RefusalKind = (typeof REFUSALS)[number];

/** Why a player's theme didn't load, as a sentence in the UI language. */
export function themeProblemText(problem: ThemeProblemView): string {
  if (problem.code !== "refused") return t(`theme.problem.${problem.code}`, problem.params);
  const kind = problem.params.kind;
  return (REFUSALS as readonly unknown[]).includes(kind)
    ? t(`theme.refused.${kind as RefusalKind}`, problem.params)
    : t("theme.problem.refused", problem.params);
}
