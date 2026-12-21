<#
.SYNOPSIS
  Installs, updates, and uninstalls the Microsoft Store edition on a GitHub runner.

.DESCRIPTION
  Starts an ordinary copy of Polymine with a game in play, installs the package beside it,
  and checks what the Store edition imports, where it keeps its files, and that the two
  copies stay apart. Then it updates the package in place and uninstalls it.

  It uses the default instance and its real folders, so it refuses to run anywhere but a
  GitHub-hosted runner. The package is unsigned, so it registers the layout folders that
  hack/store-package.ps1 leaves beside each package, which needs Developer Mode.

  Run it with Windows PowerShell, whose Appx cmdlets work without a compatibility session.

.EXAMPLE
  powershell -File hack/store-install-test.ps1 -Bin target/release -Layout target/store/layout -NextLayout target/store-next/layout
#>
param(
  # The folder with the ordinary polymine.exe and polymine-cli.exe.
  [Parameter(Mandatory)][string]$Bin,
  # The package to install, and the same one with a higher version.
  [Parameter(Mandatory)][string]$Layout,
  [Parameter(Mandatory)][string]$NextLayout
)

$ErrorActionPreference = "Stop"
if ($env:GITHUB_ACTIONS -ne "true" -or $env:RUNNER_ENVIRONMENT -ne "github-hosted") {
  throw "This test uses the player's own folders, so it runs only on a GitHub-hosted runner."
}

$repo = Split-Path -Parent $PSScriptRoot
$Bin = (Resolve-Path $Bin).Path
$Layout = (Resolve-Path $Layout).Path
$NextLayout = (Resolve-Path $NextLayout).Path
$installedCli = Join-Path $Bin "polymine-cli.exe"
$storeCli = Join-Path $env:LOCALAPPDATA "Microsoft\WindowsApps\polymine-cli.exe"
$installedData = Join-Path $env:APPDATA "Polymine"
$name = ([xml](Get-Content -Raw (Join-Path $Layout "AppxManifest.xml"))).Package.Identity.Name
$failures = 0

function Check([string]$what, [bool]$ok, $detail) {
  if ($ok) { Write-Host "ok   $what"; return }
  Write-Host "FAIL $what`: $detail"
  $script:failures++
}

# Runs a CLI and returns its reply, or null when it fails.
function Invoke-Cli([string]$cli, [string[]]$arguments) {
  # Windows PowerShell turns a program's stderr into an error, which Stop would throw.
  $ErrorActionPreference = "Continue"
  $reply = & $cli --compact @arguments 2>$null
  if ($LASTEXITCODE -eq 0) { $reply | ConvertFrom-Json }
}

function Wait-Until([int]$seconds, [scriptblock]$condition) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    if (& $condition) { return $true }
    Start-Sleep -Milliseconds 500
  }
  $false
}

# The files under a folder that an import copies, as "relative path = hash" lines.
function Get-PlayerFiles([string]$folder) {
  $wanted = "settings.json", "history.jsonl", "saves", "themes"
  $wanted | ForEach-Object { Join-Path $folder $_ } | Where-Object { Test-Path $_ } |
    ForEach-Object { Get-ChildItem $_ -Recurse -File } |
    ForEach-Object { "$($_.FullName.Substring($folder.Length)) = $((Get-FileHash $_.FullName).Hash)" } |
    Sort-Object
}

function Start-StoreApp { Start-Process "shell:AppsFolder\$family!Polymine" }

function Stop-StoreApp {
  $status = Invoke-Cli $storeCli @("status")
  if (-not $status) { return }
  $process = Get-Process -Id $status.pid
  $process.CloseMainWindow() | Out-Null
  if (-not $process.WaitForExit(15000)) { $process.Kill() }
}

$installedApp = $null
try {
  if (Get-AppxPackage -Name $name) { throw "$name is already installed." }

  # An ordinary copy with something of everything the import brings over. The history line
  # isn't a real game: the app keeps lines it can't read.
  New-Item -ItemType Directory -Force "$installedData\saves", "$installedData\themes\from-installed" | Out-Null
  Set-Content "$installedData\history.jsonl" '{"test":"from the installed copy"}' -Encoding ASCII
  Copy-Item "$repo\ui\src\themes\graphite\theme.css" "$installedData\themes\from-installed"
  $installedApp = Start-Process "$Bin\polymine.exe" -PassThru
  if (-not (Wait-Until 90 { Invoke-Cli $installedCli @("status") })) { throw "The ordinary copy didn't start." }
  Invoke-Cli $installedCli @("new", "--tiling", "kite", "--level", "amateur", "--seed", "7") | Out-Null
  Invoke-Cli $installedCli @("open", "100") | Out-Null
  if (-not (Wait-Until 30 { Test-Path "$installedData\game.json" })) { throw "The ordinary copy saved no game." }
  Copy-Item "$installedData\game.json" "$installedData\saves\kept.json"
  $before = Get-PlayerFiles $installedData
  $userPath = (Get-ItemProperty "HKCU:\Environment").Path

  Write-Host "`nInstall"
  Add-AppxPackage -Register (Join-Path $Layout "AppxManifest.xml")
  $package = Get-AppxPackage -Name $name
  $family = $package.PackageFamilyName
  $own = Join-Path $env:LOCALAPPDATA "Packages\$family"
  $data = Join-Path $own "LocalState\Polymine"
  Start-StoreApp
  Check "polymine-cli reaches the Store edition" (Wait-Until 90 { Invoke-Cli $storeCli @("status") }) "no answer"
  $paths = Invoke-Cli $storeCli @("paths")
  $paths | ConvertTo-Json | Write-Host
  Check "its data is in LocalState" ($paths.dataDir -eq $data) $paths.dataDir
  Check "its log is in LocalCache" ($paths.log -like "$own\LocalCache\Polymine\*") $paths.log
  Check "its pipe has its own name" ($paths.socket -like "*.default.store") $paths.socket

  Write-Host "`nImport"
  $game = (Invoke-Cli $storeCli @("status")).game
  Check "the game in play came along" ($game.tiling -eq "kite" -and $game.status -eq "playing") ($game | ConvertTo-Json)
  $imported = Get-PlayerFiles $data
  Check "the other files came along unchanged" (($imported -join "`n") -eq ($before -join "`n")) ($imported -join "; ")
  $after = Get-PlayerFiles $installedData
  Check "the originals are unchanged" (($after -join "`n") -eq ($before -join "`n")) ($after -join "; ")

  Write-Host "`nSide by side"
  $status = Invoke-Cli $installedCli @("status")
  Check "the ordinary copy still runs on its own data" ($status.dataDir -eq $installedData) $status.dataDir
  # This shell isn't packaged, so what it writes and reads is what Explorer shows.
  New-Item -ItemType Directory -Force "$($paths.themes)\from-outside" | Out-Null
  Copy-Item "$repo\ui\src\themes\graphite\theme.css" "$($paths.themes)\from-outside"
  $themes = (Invoke-Cli $storeCli @("theme", "list")).themes.id
  Check "it sees a theme added from outside" ($themes -contains "from-outside") ($themes -join ", ")
  # Windows puts redirected files here. The path inside the package's folder tells whose
  # they are, since the package's own name has Polymine in it.
  $redirected = @(Get-ChildItem "$own\LocalCache\Roaming", "$own\LocalCache\Local" -Recurse -File -ErrorAction SilentlyContinue |
    ForEach-Object { $_.FullName.Substring($own.Length) })
  $redirected | ForEach-Object { Write-Host "note: Windows redirected $_" }
  Check "Windows redirected none of its own files" (@($redirected -match "polymine").Count -eq 0) "see the notes above"
  $stray = Join-Path $env:LOCALAPPDATA "dev.uvw.polymine.store"
  Check "it left no folder outside its package" (-not (Test-Path $stray)) $stray
  Check "it never checked for an update" (-not (Test-Path "$data\updates.json")) "updates.json exists"
  # The manifest lets Windows start the app more than once, so the app's own lock has to
  # end the second copy and bring back the first one's window.
  $running = (Invoke-Cli $storeCli @("status")).pid
  Add-Type -Name Window -Namespace Win32 -MemberDefinition '[DllImport("user32")] public static extern bool ShowWindow(IntPtr window, int command); [DllImport("user32")] public static extern bool IsIconic(IntPtr window);'
  $window = (Get-Process -Id $running).MainWindowHandle
  [Win32.Window]::ShowWindow($window, 6) | Out-Null
  Check "its window minimizes" (Wait-Until 10 { [Win32.Window]::IsIconic($window) }) "it stayed open"
  Start-StoreApp
  Check "a second launch brings the window back" (Wait-Until 20 { -not [Win32.Window]::IsIconic($window) }) "still minimized"
  $copies = { @(Get-Process polymine | Where-Object { $_.Path -like "$Layout\*" }) }
  Check "the second copy ends" (Wait-Until 20 { (& $copies).Count -eq 1 }) "$((& $copies).Count) running"
  Check "the first copy is the one left" ((& $copies)[0].Id -eq $running) "process $((& $copies)[0].Id), not $running"
  $link = Invoke-Cli $storeCli @("link")
  Check "link changes nothing and explains" ($link.changed -eq $false -and $link.hint) ($link | ConvertTo-Json)
  Check "PATH is unchanged" ((Get-ItemProperty "HKCU:\Environment").Path -eq $userPath) "it changed"

  Write-Host "`nUpdate in place"
  Invoke-Cli $storeCli @("new", "--tiling", "cairo", "--level", "beginner", "--seed", "7") | Out-Null
  Invoke-Cli $storeCli @("open", "20") | Out-Null
  Start-Sleep -Seconds 8
  Stop-StoreApp
  $before = Get-PlayerFiles $data
  Add-AppxPackage -Register (Join-Path $NextLayout "AppxManifest.xml") -ForceApplicationShutdown
  $updated = Get-AppxPackage -Name $name
  Check "the version went up" ([version]$updated.Version -gt [version]$package.Version) $updated.Version
  Start-StoreApp
  Check "the updated copy starts" (Wait-Until 90 { Invoke-Cli $storeCli @("status") }) "no answer"
  $game = (Invoke-Cli $storeCli @("status")).game
  Check "its own game is still there, with nothing imported over it" ($game.tiling -eq "cairo") ($game | ConvertTo-Json)
  $kept = Get-PlayerFiles $data
  Check "its files are unchanged" (($kept -join "`n") -eq ($before -join "`n")) ($kept -join "; ")

  Write-Host "`nUninstall"
  Stop-StoreApp
  Remove-AppxPackage -Package $updated.PackageFullName
  Check "Windows removed the package's folder" (Wait-Until 30 { -not (Test-Path $own) }) $own
  Check "polymine-cli is gone from PATH" (-not (Test-Path $storeCli)) $storeCli
  $after = Get-PlayerFiles $installedData
  $status = Invoke-Cli $installedCli @("status")
  Check "the ordinary copy kept its game" ($status.game.tiling -eq "kite") ($status.game | ConvertTo-Json)
  Check "the ordinary copy kept its saves and themes" ((@($after) -match "kept\.json|from-installed").Count -eq 2) ($after -join "; ")
} finally {
  Get-AppxPackage -Name $name | Remove-AppxPackage
  if ($installedApp -and -not $installedApp.HasExited) { $installedApp.Kill() }
}

if ($failures) { Write-Host "::error::$failures checks failed"; exit 1 }
Write-Host "`nEvery check passed."
