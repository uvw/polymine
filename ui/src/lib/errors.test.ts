import { afterEach, describe, expect, it, vi } from "vitest";
import type { ErrorCode, ErrorReply } from "./bindings";
import { errorText, isErrorReply } from "./errors";
import en from "./i18n/en.json";

const reply = (code: ErrorCode, params: ErrorReply["params"] = {}): ErrorReply => ({
  code,
  params,
  detail: `english detail for ${code}`,
});

afterEach(() => vi.restoreAllMocks());

describe("errorText", () => {
  it("words a command's error in the UI language and logs the English detail", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(errorText(reply("updateOffline"))).toBe(
      "Polymine couldn't reach GitHub. Check the connection and try again.",
    );
    expect(warn).toHaveBeenCalledWith("english detail for updateOffline");
  });

  it("fills in the values an error names", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(errorText(reply("boardSize", { cols: 1, rows: 2, min: 3, max: 200 }))).toBe(
      "A board needs 3 to 200 cells on each side, not 1 × 2.",
    );
    expect(errorText(reply("noSave", { name: "Lunch" }))).toBe("There's no save named Lunch.");
  });

  it("falls back to the generic message for anything that isn't a command's error", () => {
    expect(errorText(new Error("boom"))).toBe("Something went wrong: Error: boom");
    expect(errorText("plain")).toBe("Something went wrong: plain");
  });

  it("has a sentence for every code", () => {
    const codes: ErrorCode[] = [
      "boardSize",
      "mineCount",
      "mineLayout",
      "invalidCell",
      "saveFailed",
      "theme",
      "noThemesFolder",
      "openFolder",
      "saveName",
      "noSave",
      "nothingToSave",
      "noSavesFolder",
      "updatesOff",
      "updateOffline",
      "updateNoInfo",
      "updateBadSignature",
      "updateFailed",
      "noUpdate",
      "updateBusy",
      "openLink",
      "internal",
    ];
    for (const code of codes) expect(`error.code.${code}` in en, code).toBe(true);
  });
});

describe("isErrorReply", () => {
  it("tells a command's error from other thrown values", () => {
    expect(isErrorReply(reply("internal"))).toBe(true);
    expect(isErrorReply({ code: "internal" })).toBe(false);
    expect(isErrorReply(null)).toBe(false);
    expect(isErrorReply("internal")).toBe(false);
  });
});
