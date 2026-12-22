## Downloads

- **Windows:**
  [Polymine_VERSION_x64-setup.exe](https://github.com/uvw/polymine/releases/download/vVERSION/Polymine_VERSION_x64-setup.exe)
- **Windows, portable:**
  [Polymine_VERSION_x64_portable.zip](https://github.com/uvw/polymine/releases/download/vVERSION/Polymine_VERSION_x64_portable.zip).
  Unzip anywhere and run `Polymine.exe`; settings and games stay in the `data`
  folder beside it.
- **Windows 11, from the Microsoft Store:**
  [Polymine](https://apps.microsoft.com/detail/9P3TJGWF07BF). It gets its
  updates from the Store. On its first start, it copies an installed copy's
  settings, history, saved games, and themes, and leaves that copy alone.
  Uninstalling it deletes its own settings and games.
- **macOS, Apple silicon (M1 and later):**
  [Polymine_VERSION_aarch64.dmg](https://github.com/uvw/polymine/releases/download/vVERSION/Polymine_VERSION_aarch64.dmg)
- **macOS, Intel:**
  [Polymine_VERSION_x64.dmg](https://github.com/uvw/polymine/releases/download/vVERSION/Polymine_VERSION_x64.dmg)
- **macOS, with Homebrew:** `brew install --cask uvw/tap/polymine`, which also
  puts `polymine-cli` on your `PATH`.

[checksums.txt](https://github.com/uvw/polymine/releases/download/vVERSION/checksums.txt)
lists each file's SHA-256, and each file carries a build provenance attestation:
`gh attestation verify <file> --repo uvw/polymine`.

## Opening an unsigned build

The release files aren't signed or notarized yet, so both systems warn on first
launch. The Microsoft Store signs its edition, so it opens without the warning.

**macOS:** open the `.dmg` and drag Polymine to Applications. macOS then blocks
the first launch. Use one of these:

1. Try to open the app once, then go to **System Settings > Privacy & Security**
   and click **Open Anyway**.
2. In Terminal, run `xattr -dr com.apple.quarantine /Applications/Polymine.app`.
3. On macOS 14 or earlier, Control-click (or right-click) Polymine in
   Applications, choose **Open**, then **Open** again.

**Windows:** SmartScreen may show "Windows protected your PC". Click **More
info**, then **Run anyway**.

## Command line

`polymine-cli` comes with the app: next to `Polymine.exe` in the install folder
on Windows, and at `/Applications/Polymine.app/Contents/MacOS/polymine-cli` on
macOS. The Microsoft Store edition puts it on your `PATH`. Run
`polymine-cli skill` for the guide coding agents use.
