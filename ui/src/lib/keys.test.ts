import { describe, expect, it } from "vitest";
import { shortcutKey } from "./keys";

const press = (key: string, code: string) => new KeyboardEvent("keydown", { key, code });

describe("shortcutKey", () => {
  it("reads the letter a Latin layout types, so AZERTY keeps its own letters", () => {
    expect(shortcutKey(press("H", "KeyH"))).toBe("h");
    expect(shortcutKey(press("w", "KeyZ"))).toBe("w");
  });

  it("falls back to the physical key on layouts without Latin letters", () => {
    expect(shortcutKey(press("ا", "KeyH"))).toBe("h"); // Arabic
    expect(shortcutKey(press("ש", "KeyA"))).toBe("a"); // Hebrew
    expect(shortcutKey(press("ц", "KeyW"))).toBe("w"); // Russian
    expect(shortcutKey(press("ب", "KeyF"))).toBe("f"); // Persian
  });

  it("keeps named keys and punctuation as they are, lowercased", () => {
    expect(shortcutKey(press("Escape", "Escape"))).toBe("escape");
    expect(shortcutKey(press(",", "Comma"))).toBe(",");
    expect(shortcutKey(press("?", "Slash"))).toBe("?");
  });
});
