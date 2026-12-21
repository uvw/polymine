<#
.SYNOPSIS
  Installs, updates, and uninstalls the Microsoft Store edition on a GitHub runner.

.DESCRIPTION
  Starts an ordinary copy of Polymine with a game in play, installs the package beside it,
  and checks what the Store edition imports, where it keeps its files, and that the two
  copies stay apart. Then it updates the package in place and uninstalls it.

  It uses the default instance and its real folders, so it refuses to run anywhere but a
  GitHub-hosted runner. Windows installs only signed packages, so the test signs copies of
  the two packages with a certificate it makes and trusts, which needs an elevated shell.

  A GitHub runner's job runs elevated, and Windows can block one program from another's
  windows when their levels differ. So a failed window check says whether the app still
  runs, and at which level.

  Run it with Windows PowerShell, whose Appx cmdlets work without a compatibility session.

.EXAMPLE
  powershell -File hack/store-install-test.ps1 -Bin target/release -Package target/store/Polymine_0.5.0_x64.msix -NextPackage target/store-next/Polymine_999.0.0_x64.msix
#>
param(
  # The folder with the ordinary polymine.exe and polymine-cli.exe.
  [Parameter(Mandatory)][string]$Bin,
  # The package to install, and the same one with a higher version.
  [Parameter(Mandatory)][string]$Package,
  [Parameter(Mandatory)][string]$NextPackage
)

$ErrorActionPreference = "Stop"
if ($env:GITHUB_ACTIONS -ne "true" -or $env:RUNNER_ENVIRONMENT -ne "github-hosted") {
  throw "This test uses the player's own folders, so it runs only on a GitHub-hosted runner."
}

$repo = Split-Path -Parent $PSScriptRoot
$Bin = (Resolve-Path $Bin).Path
$Package = (Resolve-Path $Package).Path
$NextPackage = (Resolve-Path $NextPackage).Path
# Windows hides new files a packaged program writes under AppData, so this is elsewhere.
$scratch = Join-Path $env:RUNNER_TEMP "store-install-test"
New-Item -ItemType Directory -Force $scratch | Out-Null
$installedCli = Join-Path $Bin "polymine-cli.exe"
$storeCli = Join-Path $env:LOCALAPPDATA "Microsoft\WindowsApps\polymine-cli.exe"
$installedData = Join-Path $env:APPDATA "Polymine"
# hack/store-package.ps1 leaves what it packed beside the package.
$identity = ([xml](Get-Content -Raw (Join-Path (Split-Path $Package) "layout\AppxManifest.xml"))).Package.Identity
$name = $identity.Name
$failures = 0
$cliError = ""

Add-Type -Namespace Polymine -Name Native -MemberDefinition @'
[DllImport("user32")] public static extern bool ShowWindow(IntPtr window, int command);
[DllImport("user32")] public static extern bool IsIconic(IntPtr window);
[DllImport("kernel32")] static extern IntPtr OpenProcess(uint access, bool inherit, int id);
[DllImport("kernel32")] static extern bool CloseHandle(IntPtr handle);
[DllImport("advapi32")] static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
[DllImport("advapi32")] static extern bool GetTokenInformation(IntPtr token, int kind, IntPtr buffer, int size, out int needed);
[DllImport("advapi32")] static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);
[DllImport("advapi32")] static extern IntPtr GetSidSubAuthority(IntPtr sid, uint index);

// The integrity level of a process, such as 0x2000 for medium, or -1 when Windows won't say.
public static int Integrity(int id) {
  IntPtr process = OpenProcess(0x1000, false, id);
  if (process == IntPtr.Zero) return -1;
  IntPtr token = IntPtr.Zero;
  IntPtr buffer = Marshal.AllocHGlobal(256);
  try {
    int needed;
    if (!OpenProcessToken(process, 8, out token)) return -1;
    if (!GetTokenInformation(token, 25, buffer, 256, out needed)) return -1;
    IntPtr sid = Marshal.ReadIntPtr(buffer);
    byte count = Marshal.ReadByte(GetSidSubAuthorityCount(sid));
    return Marshal.ReadInt32(GetSidSubAuthority(sid, (uint)(count - 1)));
  } finally {
    Marshal.FreeHGlobal(buffer);
    if (token != IntPtr.Zero) CloseHandle(token);
    CloseHandle(process);
  }
}
'@

function Check([string]$what, [bool]$ok, $detail) {
  if ($ok) { Write-Host "ok   $what"; return }
  Write-Host "FAIL $what`: $detail"
  $script:failures++
}

# Runs a CLI and returns its reply, or null when it fails, with the reason in $cliError.
function Invoke-Cli([string]$cli, [string[]]$arguments) {
  # Windows PowerShell turns a program's stderr into an error, which Stop would throw.
  $ErrorActionPreference = "Continue"
  $output = & $cli --compact @arguments 2>&1
  if ($LASTEXITCODE -eq 0) {
    $output | Where-Object { $_ -is [string] } | ConvertFrom-Json
  } else {
    $script:cliError = "polymine-cli exited with $LASTEXITCODE`: $output"
  }
}

function Get-Level([int]$id) {
  $level = [Polymine.Native]::Integrity($id)
  if ($level -eq 0x2000) { "medium" } elseif ($level -eq 0x3000) { "high" } else { "$level" }
}

# The running copies of the app whose program is in a folder.
function Get-Copies([string]$folder) {
  Get-Process polymine -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$folder\*" }
}

# Says for a failed check whether the app in a folder runs at all, and at which level.
function Show-Copies([string]$folder) {
  $found = @(Get-Copies $folder | ForEach-Object { "process $($_.Id) runs at $(Get-Level $_.Id) level" })
  if (-not $found) { $found = @("no copy of the app is running") }
  "$($found -join ', '); this shell runs at $(Get-Level $PID) level"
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

# Signs a copy of a package, and returns the copy's path.
function New-SignedCopy([string]$from, [string]$to) {
  $copy = Join-Path $scratch $to
  Copy-Item $from $copy
  & $signTool sign /q /fd SHA256 /sha1 $certificate.Thumbprint $copy | Out-Host
  if ($LASTEXITCODE -ne 0) { throw "signtool failed with exit code $LASTEXITCODE" }
  $copy
}

# What a CLI's paths command says when a program of the package starts it.
function Get-PathsFromPackage([string]$cli) {
  $reply = Join-Path $scratch "paths.json"
  if (Test-Path $reply) { Remove-Item $reply }
  Invoke-CommandInDesktopPackage -PackageFamilyName $family -AppId Polymine -PreventBreakaway -Command "cmd.exe" -Args "/c `"`"$cli`" --compact paths > `"$reply`"`""
  if (-not (Wait-Until 20 { (Test-Path $reply) -and (Get-Item $reply).Length -gt 0 })) { return }
  Start-Sleep -Seconds 1
  Get-Content -Raw $reply | ConvertFrom-Json
}

function Start-StoreApp { Start-Process "shell:AppsFolder\$family!Polymine" }

function Stop-StoreApp {
  $status = Invoke-Cli $storeCli @("status")
  if (-not $status) { return }
  $process = Get-Process -Id $status.pid
  $process.CloseMainWindow() | Out-Null
  if (-not $process.WaitForExit(15000)) { $process.Kill() }
}

if (Get-AppxPackage -Name $name) { throw "$name is already installed." }
$signTool = (Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\signtool.exe" |
  Sort-Object FullName | Select-Object -Last 1).FullName
$certificate = $null
$installedApp = $null
try {
  # The extensions say it's for signing code and can't issue other certificates.
  $certificate = New-SelfSignedCertificate -Type Custom -KeyUsage DigitalSignature -Subject $identity.Publisher `
    -FriendlyName "Polymine install test" -CertStoreLocation Cert:\CurrentUser\My -NotAfter (Get-Date).AddDays(1) `
    -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3", "2.5.29.19={text}")
  Export-Certificate -Cert $certificate -FilePath "$scratch\test.cer" | Out-Null
  Import-Certificate -FilePath "$scratch\test.cer" -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null
  $signed = New-SignedCopy $Package "first.msix"
  $signedNext = New-SignedCopy $NextPackage "next.msix"

  # An ordinary copy with something of everything the import brings over. The history line
  # isn't a real game: the app keeps lines it can't read.
  New-Item -ItemType Directory -Force "$installedData\saves", "$installedData\themes\from-installed" | Out-Null
  Set-Content "$installedData\history.jsonl" '{"test":"from the installed copy"}' -Encoding ASCII
  Copy-Item "$repo\ui\src\themes\graphite\theme.css" "$installedData\themes\from-installed"
  $installedApp = Start-Process "$Bin\polymine.exe" -PassThru
  if (-not (Wait-Until 90 { Invoke-Cli $installedCli @("status") })) {
    throw "The ordinary copy didn't answer: $(Show-Copies $Bin). $cliError"
  }
  Invoke-Cli $installedCli @("new", "--tiling", "kite", "--level", "amateur", "--seed", "7") | Out-Null
  Invoke-Cli $installedCli @("open", "100") | Out-Null
  if (-not (Wait-Until 30 { Test-Path "$installedData\game.json" })) { throw "The ordinary copy saved no game." }
  Copy-Item "$installedData\game.json" "$installedData\saves\kept.json"
  $before = Get-PlayerFiles $installedData
  $userPath = (Get-ItemProperty "HKCU:\Environment").Path

  Write-Host "`nInstall"
  Add-AppxPackage -Path $signed
  $installed = Get-AppxPackage -Name $name
  Write-Host "$($installed.PackageFullName) in $($installed.InstallLocation)"
  $family = $installed.PackageFamilyName
  Check "its family name is the one in Partner Center" ($family -eq "MaxKostovetski.Polymine_ze7n70vv5w8nm") $family
  $own = Join-Path $env:LOCALAPPDATA "Packages\$family"
  $data = Join-Path $own "LocalState\Polymine"
  Start-StoreApp
  Check "polymine-cli reaches the Store edition" (Wait-Until 90 { Invoke-Cli $storeCli @("status") }) "$(Show-Copies $installed.InstallLocation). $cliError"
  $levels = @($Bin, $installed.InstallLocation | ForEach-Object { Get-Copies $_ } | ForEach-Object { Get-Level $_.Id })
  Write-Host "Levels: this shell $(Get-Level $PID), the ordinary copy and the Store edition $($levels -join ' and ')"
  Check "both copies run at one level" ($levels.Count -eq 2 -and $levels[0] -eq $levels[1]) ($levels -join ", ")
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
  $record = Get-Content -Raw "$data\imported.json" | ConvertFrom-Json
  Check "nothing is left to import" (@($record.missing).Count -eq 0) ($record.missing -join ", ")
  $after = Get-PlayerFiles $installedData
  Check "the originals are unchanged" (($after -join "`n") -eq ($before -join "`n")) ($after -join "; ")

  Write-Host "`nSide by side"
  $status = Invoke-Cli $installedCli @("status")
  Check "the ordinary copy still runs on its own data" ($status.dataDir -eq $installedData) $status.dataDir
  # A program can inherit the package of the one that starts it. An ordinary copy keeps its
  # own folder even then. With a manifest beside it, the same program takes the package's
  # folder, which shows that it did inherit one.
  $fromPackage = Get-PathsFromPackage $installedCli
  Check "the ordinary CLI keeps its folder when a packaged program starts it" ($fromPackage.dataDir -eq $installedData) $fromPackage.dataDir
  $control = Join-Path $scratch "with-manifest"
  New-Item -ItemType Directory -Force $control | Out-Null
  Copy-Item $installedCli $control
  Set-Content "$control\AppxManifest.xml" "" -Encoding ASCII
  $fromPackage = Get-PathsFromPackage "$control\polymine-cli.exe"
  Check "that check ran with the package's identity" ($fromPackage.dataDir -eq $data) $fromPackage.dataDir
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
  # The manifest lets Windows start the app more than once, so the app's own lock has to
  # end the second copy and bring back the first one's window.
  $running = (Invoke-Cli $storeCli @("status")).pid
  $window = (Get-Process -Id $running).MainWindowHandle
  Check "it has a window" ($window -ne [IntPtr]::Zero) (Show-Copies $installed.InstallLocation)
  [Polymine.Native]::ShowWindow($window, 6) | Out-Null
  Check "its window minimizes" (Wait-Until 10 { [Polymine.Native]::IsIconic($window) }) "it stayed open: $(Show-Copies $installed.InstallLocation)"
  Start-StoreApp
  Check "a second launch brings the window back" (Wait-Until 20 { -not [Polymine.Native]::IsIconic($window) }) "still minimized: $(Show-Copies $installed.InstallLocation)"
  Check "the second copy ends" (Wait-Until 20 { @(Get-Copies $installed.InstallLocation).Count -eq 1 }) (Show-Copies $installed.InstallLocation)
  $left = @(Get-Copies $installed.InstallLocation).Id
  Check "the first copy is the one left" ("$left" -eq "$running") "process $left, not $running"
  $link = Invoke-Cli $storeCli @("link")
  Check "link changes nothing and explains" ($link.changed -eq $false -and $link.hint) ($link | ConvertTo-Json)
  Check "PATH is unchanged" ((Get-ItemProperty "HKCU:\Environment").Path -eq $userPath) "it changed"

  Write-Host "`nUpdate in place"
  Invoke-Cli $storeCli @("new", "--tiling", "cairo", "--level", "beginner", "--seed", "7") | Out-Null
  Invoke-Cli $storeCli @("open", "20") | Out-Null
  Start-Sleep -Seconds 8
  Stop-StoreApp
  # An imported save the player deletes must not come back.
  Remove-Item "$data\saves\kept.json"
  $before = Get-PlayerFiles $data
  Add-AppxPackage -Path $signedNext -ForceApplicationShutdown
  $updated = Get-AppxPackage -Name $name
  Check "the version went up" ([version]$updated.Version -gt [version]$installed.Version) $updated.Version
  Start-StoreApp
  Check "the updated copy starts" (Wait-Until 90 { Invoke-Cli $storeCli @("status") }) "$(Show-Copies $updated.InstallLocation). $cliError"
  $game = (Invoke-Cli $storeCli @("status")).game
  Check "its own game is still there, with nothing imported over it" ($game.tiling -eq "cairo" -and $game.status -eq "playing") ($game | ConvertTo-Json)
  $kept = Get-PlayerFiles $data
  Check "its files are unchanged, and the deleted save stays deleted" (($kept -join "`n") -eq ($before -join "`n")) ($kept -join "; ")

  # The ordinary copy records its check for an update, which shows that one had time to run.
  if (Test-Path "$installedData\updates.json") {
    Check "it never checked for an update" (-not (Test-Path "$data\updates.json")) "updates.json exists"
  } else {
    Write-Host "::warning::The ordinary copy reached no update server, so the Store edition's silence proves nothing."
  }

  Write-Host "`nUninstall"
  Check "polymine-cli is on PATH before it" (Test-Path $storeCli) $storeCli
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
  if ($certificate) {
    Remove-Item "Cert:\CurrentUser\My\$($certificate.Thumbprint)", "Cert:\LocalMachine\TrustedPeople\$($certificate.Thumbprint)" -ErrorAction SilentlyContinue
  }
}

if ($failures) { Write-Host "::error::$failures checks failed"; exit 1 }
Write-Host "`nEvery check passed."
exit 0
