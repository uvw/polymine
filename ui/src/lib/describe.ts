import type { CellView } from "./bindings";
import { t } from "./i18n";

/**
 * Spoken description of a cell for screen readers, with one-based row and
 * column. Each state is a whole sentence, so languages with cases and genders
 * can word it their own way.
 */
export function describeCell(view: CellView, row: number, col: number): string {
  const at = { row: row + 1, col: col + 1 };
  switch (view.kind) {
    case "closed":
      if (view.mark === "flag") return t("a11y.cellFlagged", at);
      if (view.mark === "question") return t("a11y.cellQuestion", at);
      return t("a11y.cellClosed", at);
    case "open":
      if (view.adjacent === 0) return t("a11y.cellEmpty", at);
      return t("a11y.cellMines", { ...at, count: view.adjacent });
    case "mine":
      return view.exploded ? t("a11y.cellExploded", at) : t("a11y.cellMine", at);
    case "wrongFlag":
      return t("a11y.cellWrongFlag", at);
  }
}

/** Spoken hint for screen readers, with the hinted cell's one-based row and column. */
export function describeHint(hint: string, row: number, col: number): string {
  return t("a11y.hint", { row: row + 1, col: col + 1, hint });
}
