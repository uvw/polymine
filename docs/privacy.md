# Privacy

## Summary

Polymine has no account, no ads, and no analytics. Your settings and games stay
on your computer unless you share your history yourself. The game goes online
only to check GitHub for a new version, and the Microsoft Store edition doesn't
do that.

This policy covers Polymine in every edition, its command line `polymine-cli`,
and its website.

## What Polymine stores

Polymine keeps these files on your computer:

| What              | Holds                                                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings          | Your choices and the player names. The first player name is your user name on the computer, and you can change it.                                            |
| Finished games    | For each game: the player name, tiling, level, board size, result, time, clicks, cells opened, whether the assistant helped, and when it ended                |
| Unfinished games  | The game in play and the games you save by name, move by move                                                                                                 |
| Themes            | The theme folders you add                                                                                                                                     |
| Window and checks | Where the window was, and when Polymine last checked for a new version                                                                                        |
| Logs              | Errors, update checks, and pauses when the computer sleeps. A line can name a file's path, which can include your user name. Nothing sends the logs anywhere. |
| Runtime files     | The list of running copies, the games `polymine-cli` plays without a window, and the files of the web component that draws the window                         |

They are in these folders:

| Edition                           | Your files                                        | Logs and runtime files                                                                 |
| --------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Windows, from the setup program   | `%APPDATA%\Polymine`                              | `%LOCALAPPDATA%\dev.uvw.polymine`                                                      |
| Windows, portable                 | The `data` folder beside `Polymine.exe`           | The same folder                                                                        |
| Windows, from the Microsoft Store | `LocalState\Polymine` in the app's package folder | `LocalCache\Polymine` in the app's package folder                                      |
| macOS                             | `~/Library/Application Support/Polymine`          | `~/Library/Application Support/dev.uvw.polymine` and `~/Library/Logs/dev.uvw.polymine` |

Windows keeps package folders in `%LOCALAPPDATA%\Packages`. On its first start,
the Store edition copies your settings, games, and themes from
`%APPDATA%\Polymine` when an installed copy left them there. It changes nothing
in that folder, and nothing leaves your computer.

## Network

Polymine makes these requests:

1. **New versions.** An installed copy asks GitHub for the latest release when
   it starts, at most once a day. "Check for updates automatically" in General
   settings turns this off. The "Check for updates" button there asks at once,
   and "Install and restart" downloads the new version from GitHub. The portable
   and Microsoft Store editions never ask, and the Store delivers its edition's
   updates.
2. **Sharing your history.** `polymine-cli sync` contacts GitHub only when you
   run it, with a gist and a token you supply. It adds your ranked games, player
   names included, to that gist, and copies the gist's games to your computer.
   Anyone who has the address of a gist can read it, even a secret one. Polymine
   doesn't save the token.

These requests carry no settings and no identifiers besides the token you
supply. GitHub sees your IP address, as with any visit, under the [GitHub
privacy statement][github-privacy].

Links in Polymine open in your browser.

## Microsoft's part on Windows

WebView2, a part of Windows made by Microsoft, draws Polymine's window. It may
send its own diagnostic data and crash reports to Microsoft. [Data and privacy
in WebView2][webview2-privacy] says what they hold, and the Diagnostic data
setting in Windows controls the optional part. Polymine receives none of it.

When WebView2 is missing, Polymine's setup program downloads it from Microsoft.
The [Microsoft privacy statement][microsoft-privacy] covers WebView2 and the
Microsoft Store.

## Deleting your data

1. **Windows, from the setup program:** uninstalling keeps your files unless you
   tick "Delete the application data". Ticking it removes both folders above.
2. **Windows, portable:** delete the folder you unzipped.
3. **Windows, from the Microsoft Store:** uninstalling Polymine deletes both
   folders above. The files an installed copy left in `%APPDATA%\Polymine` are
   separate.
4. **macOS:** moving the app to the Trash keeps your files. Delete the folders
   above, or run `brew uninstall --zap polymine` if you installed it with
   Homebrew.
5. **A gist you shared to:** delete it on GitHub.

## What Polymine doesn't do

1. No accounts or sign-in.
2. No analytics, usage statistics, or advertising.
3. No crash reports of its own. A crash writes its reason to the log on your
   computer.
4. No sharing or selling of data, since its author receives none.

## Website

The website, <https://uvw.github.io/polymine/>, has no analytics, ads, or
trackers. Your browser remembers the light or dark theme you pick there. GitHub
Pages hosts the site and may log visitors' IP addresses under the GitHub privacy
statement.

## Changes and contact

Changes to this policy go into this file, and its history is on GitHub. Ask a
question or report a problem in an
[issue](https://github.com/uvw/polymine/issues). Report a security problem
privately, as [the security policy](../SECURITY.md) describes.

[github-privacy]:
  https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement
[microsoft-privacy]: https://privacy.microsoft.com/privacystatement
[webview2-privacy]:
  https://learn.microsoft.com/microsoft-edge/webview2/concepts/data-privacy
