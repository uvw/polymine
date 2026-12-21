# Windows runbooks

## Summary

Testing the NSIS installer, building a release's Windows files by hand, and
building the Microsoft Store package need a Windows machine. All need the Rust
toolchain and Node.js from [Prerequisites](../CONTRIBUTING.md#prerequisites) in
CONTRIBUTING.md.

## Testing the installer

Run this after any change to the NSIS installer, its hooks in
`src-tauri/windows/hooks.nsh`, or where Polymine keeps its data:

```powershell
cargo build --release -p polymine-cli
New-Item -ItemType Directory -Force src-tauri/binaries
Copy-Item target/release/polymine-cli.exe src-tauri/binaries/polymine-cli-x86_64-pc-windows-msvc.exe
npx tauri build --bundles nsis --config src-tauri/tauri.bundle-cli.conf.json
cargo build -p polymine-cli
powershell -ExecutionPolicy Bypass -File hack/windows-installer-test.ps1 -ResetPlayerData
```

The script uninstalls Polymine and deletes its data on purpose, so it refuses to
run without `-ResetPlayerData`. It backs up `%APPDATA%\Polymine`, both
`dev.uvw.polymine` folders, and the user's `PATH` first. It restores them at the
end, whatever the outcome, and leaves the tested build installed. The header of
`hack/windows-installer-test.ps1` lists every check: install, quit, uninstall
with and without the data, and the uninstall an update runs.

1. The installer's hooks run `polymine-cli link` and `unlink` for the `PATH`,
   since NSIS strings stop at 1,024 characters and many `PATH`s are longer.
2. The script ticks the uninstaller's box and presses Uninstall through Win32
   messages, so it also runs over Remote Desktop.
3. The debug `polymine-cli` from the fifth command lets the script leave a game
   unfinished, so `game.json` gets checked too.
4. Makensis prints one warning, `LangString "choowHowToInstall" is not set`. It
   comes from Tauri's own NSIS template, not from Polymine's hooks.

## Building the release files on Windows

Releases come from the release workflow ([releasing.md](releasing.md)).
`hack/release-windows.ps1` makes the same Windows files on this machine, the
NSIS installer with `polymine-cli` bundled and the portable ZIP, to test them.
It publishes nothing: a local build records this machine's home folder in the
binaries, and nothing attests it.

```powershell
pwsh hack/release-windows.ps1
pwsh hack/release-windows.ps1 -Tag v0.0.3 -InstallerTest
```

1. `-Tag` checks the tag against every version file first.
2. `-InstallerTest` runs the installer test above on the new installer.

## Microsoft Store package

`hack/store-package.ps1` packs a release build into the unsigned MSIX that goes
to Partner Center
([decision 60](decisions.md#60-the-microsoft-store-edition-is-an-msix-package)).
It needs the Windows SDK, and installs nothing:

```powershell
cargo build --release -p polymine-cli
npx tauri build --no-bundle
pwsh hack/store-package.ps1
```

1. `-IdentityName`, `-Publisher`, and `-PublisherDisplayName` default to the
   values on Partner Center's `Product identity` page, which the package must
   match.
2. `-RaiseMajor` adds one to the version's first number, for when Partner Center
   refuses a 0 there.
3. The manifest is `src-tauri/msix/AppxManifest.xml`. The script fills in its
   languages from `ui/src/lib/i18n`. `node hack/app-icon.mjs` draws the logos.

For a submission, pack the two programs from the published release's portable
ZIP, so the Store gets the files the release attests. Check out the release's
tag first, since the script takes the version, languages, and logos from the
checkout:

```powershell
gh release download v<version> --pattern "*_portable.zip" --dir target/store-release
gh attestation verify target/store-release/Polymine_<version>_x64_portable.zip --repo uvw/polymine
Expand-Archive target/store-release/Polymine_<version>_x64_portable.zip target/store-release
pwsh hack/store-package.ps1 -Bin target/store-release/Polymine
```

The script copies only the two programs, so the ZIP's `portable` marker stays
out of the package.

The `Store package` workflow, `.github/workflows/store.yml`, builds the package
on a GitHub runner for each pull request that changes it. The workflow tests the
package in two ways, which both install it, so both refuse to run anywhere but a
GitHub-hosted runner:

1. `hack/store-install-test.ps1` starts an ordinary copy with a game in play,
   installs the package beside it, updates it in place, and uninstalls it. It
   checks the import, the folders, the lock, the pipe, and `polymine-cli`.
2. `hack/store-certify.ps1` runs the Windows App Certification Kit, which Store
   certification resembles. The `certification-report` artifact holds the full
   report.
