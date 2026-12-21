<#
.SYNOPSIS
  Builds the Microsoft Store package from a release build of Polymine.

.DESCRIPTION
  Stages polymine.exe, polymine-cli.exe, the licenses, and the logos in -OutDir\layout with
  a manifest that lists every language of the app, then packs them into
  -OutDir\Polymine_<version>_x64.msix. The package is unsigned: the Store signs it, and
  Windows won't install it before that. The logos come from node hack/app-icon.mjs.

  The package carries the app's version with a fourth number of 0, which the Store keeps for
  itself. Microsoft's documentation says the first number can't be 0, but the Store lists
  packages whose first number is. If Partner Center refuses one, -RaiseMajor makes the first
  number one more than the app's: 0.5.0 becomes 1.5.0.0. Once a raised version is published,
  every later one needs the switch, since the Store offers players only higher versions.

  The identity's defaults come from Partner Center's Product identity page. Needs makeappx.exe and
  makepri.exe from the Windows SDK.

.EXAMPLE
  cargo build --release -p polymine-cli
  npx tauri build --no-bundle
  pwsh hack/store-package.ps1
#>
param(
  # The folder with polymine.exe and polymine-cli.exe.
  [string]$Bin = "target/release",
  [string]$OutDir = "target/store",
  # The app's version, by default the one in tauri.conf.json.
  [string]$Version = "",
  [switch]$RaiseMajor,
  [string]$IdentityName = "MaxKostovetski.Polymine",
  [string]$Publisher = "CN=D088CE40-2C5C-41C3-85D3-5AE181366F34",
  [string]$PublisherDisplayName = "Max Kostovetski",
  [string]$DisplayName = "Polymine"
)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
function In-Repo([string]$path) {
  if ([IO.Path]::IsPathRooted($path)) { return $path }
  Join-Path $repo $path
}

$config = Get-Content -Raw (In-Repo "src-tauri/tauri.conf.json") | ConvertFrom-Json
if (-not $Version) { $Version = $config.version }
if ($Version -notmatch '^(\d+)\.(\d+)\.(\d+)$') { throw "$Version isn't a MAJOR.MINOR.PATCH version" }
$major = [int]$Matches[1]
if ($RaiseMajor) { $major++ }
$packageVersion = "$major.$($Matches[2]).$($Matches[3]).0"

$makeAppx = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\makeappx.exe" -ErrorAction SilentlyContinue |
  Sort-Object FullName | Select-Object -Last 1
if (-not $makeAppx) { throw "No makeappx.exe; install the Windows SDK." }
$makePri = Join-Path $makeAppx.DirectoryName "makepri.exe"

$OutDir = In-Repo $OutDir
$Bin = In-Repo $Bin
$layout = Join-Path $OutDir "layout"
if (Test-Path $layout) { Remove-Item -Recurse -Force $layout }
New-Item -ItemType Directory -Force "$layout/Assets" | Out-Null
Copy-Item "$Bin/polymine.exe" "$layout/Polymine.exe"
Copy-Item "$Bin/polymine-cli.exe" "$layout/polymine-cli.exe"
Copy-Item (In-Repo "LICENSE-APACHE"), (In-Repo "LICENSE-MIT") $layout
Copy-Item (In-Repo "src-tauri/msix/Assets/*.png") "$layout/Assets"

# English comes first, which makes it the default.
$languages = Get-ChildItem (In-Repo "ui/src/lib/i18n/*.json") | ForEach-Object BaseName | Where-Object { $_ -ne "en" } | Sort-Object
$resources = @("en-us") + $languages | ForEach-Object { "<Resource Language=`"$_`" />" }

$manifest = Get-Content -Raw (In-Repo "src-tauri/msix/AppxManifest.xml")
$values = @{
  IdentityName         = $IdentityName
  Publisher            = $Publisher
  PublisherDisplayName = $PublisherDisplayName
  DisplayName          = $DisplayName
  Description          = $config.bundle.shortDescription
  Version              = $packageVersion
}
foreach ($token in $values.Keys) {
  $manifest = $manifest.Replace("{$token}", [Security.SecurityElement]::Escape($values[$token]))
}
$manifest = $manifest.Replace("{Languages}", $resources -join "`n    ")
Set-Content "$layout/AppxManifest.xml" $manifest -Encoding utf8

& $makePri new /pr $layout /cf (In-Repo "src-tauri/msix/priconfig.xml") /mn "$layout/AppxManifest.xml" /of "$OutDir/resources.pri" /o | Out-Null
if ($LASTEXITCODE -ne 0) { throw "makepri failed with exit code $LASTEXITCODE" }
Move-Item "$OutDir/resources.pri" $layout -Force

$package = Join-Path $OutDir "Polymine_${Version}_x64.msix"
$log = & $makeAppx.FullName pack /o /h SHA256 /d $layout /p $package
if ($LASTEXITCODE -ne 0) { throw "makeappx failed:`n$($log -join "`n")" }
Write-Host "Built $package, $([math]::Round((Get-Item $package).Length / 1MB, 1)) MB"
Write-Host "Identity: Name=$IdentityName Publisher=$Publisher Version=$packageVersion"
Write-Host "Languages: en-us, $($languages -join ', ')"
