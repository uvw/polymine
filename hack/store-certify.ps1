<#
.SYNOPSIS
  Runs the Windows App Certification Kit on the Microsoft Store package.

.DESCRIPTION
  Writes the kit's report to -Report and prints each test's result. Exits 1 when the
  overall result isn't PASS, which a failed required test causes. A failed optional test
  only prints a warning, since the Store doesn't judge a package by those.

  Needs an elevated shell and the kit, which comes with the Windows SDK. The kit installs
  the package while it runs, so this refuses to run anywhere but a GitHub-hosted runner.

.EXAMPLE
  pwsh hack/store-certify.ps1 -Package target/store/Polymine_0.5.0_x64.msix -Report target/store/certification.xml
#>
param(
  [Parameter(Mandatory)][string]$Package,
  [Parameter(Mandatory)][string]$Report
)

$ErrorActionPreference = "Stop"
if ($env:GITHUB_ACTIONS -ne "true" -or $env:RUNNER_ENVIRONMENT -ne "github-hosted") {
  throw "The kit installs the package, so this runs only on a GitHub-hosted runner."
}
$appcert = Join-Path ${env:ProgramFiles(x86)} "Windows Kits\10\App Certification Kit\appcert.exe"
if (-not (Test-Path $appcert)) { throw "No appcert.exe; install the Windows SDK's App Certification Kit." }
$Package = (Resolve-Path $Package).Path
$Report = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Report)
if (Test-Path $Report) { Remove-Item $Report }

& $appcert reset | Out-Host
& $appcert test -appxpackagepath $Package -reportoutputpath $Report | Out-Host
if (-not (Test-Path $Report)) { throw "appcert.exe wrote no report (exit code $LASTEXITCODE)" }

[xml]$xml = Get-Content -Raw $Report
foreach ($test in $xml.REPORT.REQUIREMENTS.REQUIREMENT.TEST) {
  $result = $test.RESULT.InnerText.Trim()
  $optional = $test.OPTIONAL -eq "TRUE"
  Write-Host ("{0,-12}{1}{2}" -f $result, $test.NAME, $(if ($optional) { " (optional)" }))
  if ($result -eq "PASS") { continue }
  foreach ($message in $test.MESSAGES.MESSAGE) { Write-Host "            $($message.TEXT)" }
  if ($optional) { Write-Host "::warning::Optional certification test: $($test.NAME): $result" }
}

$overall = $xml.REPORT.OVERALL_RESULT
Write-Host "Overall result: $overall"
if ($overall -ne "PASS") {
  Write-Host "::error::The Windows App Certification Kit's overall result is $overall"
  exit 1
}
