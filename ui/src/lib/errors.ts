import type { ErrorReply } from "./bindings";
import { t } from "./i18n";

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
