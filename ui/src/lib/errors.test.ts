import { afterEach, describe, expect, it, vi } from "vitest";
import type { ErrorCode, ErrorReply } from "./bindings";
import { REFUSALS, errorText, isErrorReply, themeProblemText } from "./errors";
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

describe("themeProblemText", () => {
  it("words a folder problem from the shell", () => {
    expect(themeProblemText({ code: "missingCss", params: {} })).toBe(
      "The folder has no theme.css.",
    );
    expect(
      themeProblemText({ code: "previewSize", params: { width: 2000, height: 10, max: 1024 } }),
    ).toBe("preview.png is 2,000 by 10 pixels; the most is 1,024 by 1,024.");
  });

  it("words each refusal as its own sentence", () => {
    expect(
      themeProblemText({ code: "refused", params: { name: "flag.svg", kind: "script" } }),
    ).toBe("flag.svg contains a script, which themes can't use.");
  });

  it("words a format problem from the UI's check, and a built-in name", () => {
    expect(themeProblemText({ code: "noValue", params: { name: "--board" } })).toBe(
      "--board has no value.",
    );
    expect(themeProblemText({ code: "builtInName", params: {} })).toBe(
      "A built-in theme already has this name.",
    );
  });

  it("falls back to the generic sentence for a refusal it doesn't know", () => {
    expect(themeProblemText({ code: "refused", params: { name: "a.svg", kind: "new" } })).toBe(
      "a.svg contains something themes can't use.",
    );
  });

  it("has a sentence for every code and refusal", () => {
    const keys = Object.keys(en);
    const codes = [
      ...["invalidId", "notFound", "notAFolder", "link", "subfolder", "notAFile"],
      ...["unexpectedFile", "tooManyFiles", "tooLarge", "folderTooLarge", "missingCss"],
      ...["notText", "notSvg", "outsideReference", "notPng", "previewSize", "changed"],
      ...["tooMany", "unreadable", "builtInName", "cssTooLarge", "cssBackslash"],
      ...["noHeader", "notOneRule", "missingHeaderField", "badFormat", "newerFormat"],
      ...["headerFieldTooLong", "unknownRelaxation", "unclosedComment", "unclosedString"],
      ...["notADeclaration", "notACustomProperty", "nameTooLong", "systemAccent"],
      ...["tooManyVariables", "noValue", "valueTooLong", "brokenQuote", "badCharacter"],
      ...["forbiddenCall", "callAfterValue", "unbalancedParentheses"],
    ];
    for (const code of codes) {
      expect(
        keys.some((k) => k.startsWith(`theme.problem.${code}`)),
        code,
      ).toBe(true);
    }
    for (const kind of REFUSALS) expect(`theme.refused.${kind}` in en, kind).toBe(true);
  });
});
