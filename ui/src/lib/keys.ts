/**
 * The key a shortcut matches, lowercased. A layout without Latin letters, such
 * as Arabic, Hebrew, Persian, or Russian, types other characters on the letter
 * keys, so those fall back to the physical key and the shortcuts keep working.
 * Latin layouts keep the letter they type, so AZERTY's W stays W.
 */
export function shortcutKey(event: KeyboardEvent): string {
  const { key, code } = event;
  if (key.length === 1 && !/[a-z]/i.test(key) && /\p{L}/u.test(key)) {
    const physical = /^Key([A-Z])$/.exec(code);
    if (physical?.[1]) return physical[1].toLowerCase();
  }
  return key.toLowerCase();
}
