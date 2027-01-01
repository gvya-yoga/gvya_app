<#
.SYNOPSIS
  Verifies Motorola Edge 50 Neo (or specified Android device), establishes and
  monitors `adb reverse tcp:3000 tcp:3000`, confirms real NestJS API reachability,
  and runs Flutter physical-device integration tests in a SINGLE shell session
  (preventing `adb` daemon teardown between separate commands).

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts/verify-android-device.ps1 -DeviceId ZD222P2DGK -ApiPort 3000
#>
[CmdletBinding()]
param(
  [string]$DeviceId = "ZD222P2DGK",
  [int]$ApiPort = 3000,
  [string]$TestFile = "integration_test/customer_journeys_test.dart",
  [switch]$SkipApiCheck
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$AppDir = Join-Path $RepoRoot "apps\customer-app"

function Resolve-AdbPath {
  $cmd = Get-Command adb -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }

  $candidates = @()
  if ($env:ANDROID_HOME) { $candidates += (Join-Path $env:ANDROID_HOME "platform-tools\adb.exe") }
  if ($env:ANDROID_SDK_ROOT) { $candidates += (Join-Path $env:ANDROID_SDK_ROOT "platform-tools\adb.exe") }
  if ($env:LOCALAPPDATA) { $candidates += (Join-Path $env:LOCALAPPDATA "Android\Sdk\platform-tools\adb.exe") }

  $localProps = Join-Path $AppDir "android\local.properties"
  if (Test-Path $localProps) {
    $sdkLine = Get-Content $localProps | Where-Object { $_ -match "^sdk\.dir=" } | Select-Object -First 1
    if ($sdkLine) {
      $rawDir = ($sdkLine -replace "^sdk\.dir=", "").Trim() -replace "\\\\", "\" -replace "\\:", ":"
      $candidates += (Join-Path $rawDir "platform-tools\adb.exe")
    }
  }

  foreach ($p in $candidates) {
    if ($p -and (Test-Path $p)) { return $p }
  }
  throw "adb.exe not found. Checked PATH, ANDROID_HOME, ANDROID_SDK_ROOT, LOCALAPPDATA, and apps/customer-app/android/local.properties."
}

function Write-Diag {
  param([string]$Message, [string]$Level = "INFO")
  $ts = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
  Write-Host "[$ts] [$Level] $Message"
}

function Get-ReverseMappings {
  param([string]$Adb, [string]$Serial)
  $out = & $Adb -s $Serial reverse --list 2>&1
  return @($out | ForEach-Object { "$_" } | Where-Object { $_.Trim().Length -gt 0 })
}

function Test-ReverseMapping {
  param([string]$Adb, [string]$Serial, [int]$Port)
  $mappings = Get-ReverseMappings -Adb $Adb -Serial $Serial
  $target = "tcp:$Port tcp:$Port"
  return [PSCustomObject]@{
    Present  = ($mappings -match [regex]::Escape($target)).Count -gt 0
    Mappings = $mappings
  }
}

function Print-FailureDiagnostics {
  param([string]$Adb, [string]$Serial, [int]$Port)
  Write-Diag "=== CONNECTIVITY DIAGNOSTICS ===" "WARN"
  try {
    Write-Diag ("adb version: " + ((& $Adb version 2>&1) -join " | ")) "WARN"
    Write-Diag ("adb devices -l: " + ((& $Adb devices -l 2>&1) -join " | ")) "WARN"
    Write-Diag ("adb reverse --list: " + ((& $Adb -s $Serial reverse --list 2>&1) -join " | ")) "WARN"
    $state = (& $Adb -s $Serial get-state 2>&1) -join " "
    $model = (& $Adb -s $Serial shell getprop ro.product.model 2>&1) -join " "
    $ver = (& $Adb -s $Serial shell getprop ro.build.version.release 2>&1) -join " "
    Write-Diag "device state=$state model=$model android=$ver" "WARN"
    $usb = (& $Adb -s $Serial shell getprop sys.usb.state 2>&1) -join " "
    Write-Diag "sys.usb.state=$usb" "WARN"
  } catch {
    Write-Diag "Could not collect full device diagnostics: $_" "WARN"
  }
  try {
    $hostPort = Test-NetConnection -ComputerName 127.0.0.1 -Port $Port -WarningAction SilentlyContinue
    Write-Diag "Host TCP 127.0.0.1:$Port reachable=$($hostPort.TcpTestSucceeded)" "WARN"
  } catch {
    Write-Diag "Host TCP probe failed: $_" "WARN"
  }
}

$Adb = Resolve-AdbPath
Write-Diag "Resolved adb: $Adb"
Write-Diag "Target device: $DeviceId | API port: $ApiPort"

# 1. Start adb server explicitly inside this session and inspect attached devices
& $Adb start-server | Out-Null
$devicesRaw = & $Adb devices -l
Write-Diag "Attached devices:"
$devicesRaw | ForEach-Object { Write-Host "  $_" }

$deviceLine = $devicesRaw | Where-Object { $_ -match "^$([regex]::Escape($DeviceId))\s+" } | Select-Object -First 1
if (-not $deviceLine) {
  Write-Diag "Device '$DeviceId' is not connected or not visible to adb." "ERROR"
  Write-Diag "Checklist: (1) Connect USB cable, (2) Enable Developer Options & USB debugging, (3) Accept RSA debugging prompt on phone, (4) Switch USB mode to File Transfer (MTP) if needed." "ERROR"
  exit 2
}
if ($deviceLine -match "\bunauthorized\b") {
  Write-Diag "Device '$DeviceId' is UNAUTHORIZED. Unlock the phone and approve the USB debugging prompt." "ERROR"
  exit 2
}
if ($deviceLine -match "\boffline\b") {
  Write-Diag "Device '$DeviceId' is OFFLINE. Reconnect USB or toggle USB debugging." "ERROR"
  exit 2
}

$model = (& $Adb -s $DeviceId shell getprop ro.product.model 2>&1).Trim()
$androidVersion = (& $Adb -s $DeviceId shell getprop ro.build.version.release 2>&1).Trim()
Write-Diag "Connected device verified: model='$model', android='$androidVersion'"

# 2. Establish adb reverse tcp:<port> tcp:<port>
Write-Diag "Establishing adb reverse tcp:$ApiPort tcp:$ApiPort ..."
$existingRev = Test-ReverseMapping -Adb $Adb -Serial $DeviceId -Port $ApiPort
if ($existingRev.Present) {
  $prevEap = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  & $Adb -s $DeviceId reverse --remove "tcp:$ApiPort" 2>$null | Out-Null
  $ErrorActionPreference = $prevEap
}
& $Adb -s $DeviceId reverse "tcp:$ApiPort" "tcp:$ApiPort"
if ($LASTEXITCODE -ne 0) {
  Write-Diag "Failed to establish adb reverse mapping." "ERROR"
  Print-FailureDiagnostics -Adb $Adb -Serial $DeviceId -Port $ApiPort
  exit 3
}

# 3. Verify mapping
$rev = Test-ReverseMapping -Adb $Adb -Serial $DeviceId -Port $ApiPort
if (-not $rev.Present) {
  Write-Diag "adb reverse mapping tcp:$ApiPort -> tcp:$ApiPort missing right after creation! List: $($rev.Mappings -join ', ')" "ERROR"
  Print-FailureDiagnostics -Adb $Adb -Serial $DeviceId -Port $ApiPort
  exit 3
}
Write-Diag "Verified adb reverse mapping: $($rev.Mappings -join ', ')"

# 4. Confirm real API reachability from host and from device (never mocked)
if (-not $SkipApiCheck) {
  $liveUrl = "http://127.0.0.1:$ApiPort/api/v1/health/live"
  $readyUrl = "http://127.0.0.1:$ApiPort/api/v1/health/ready"
  Write-Diag "Probing host API: $liveUrl"
  try {
    $liveResp = Invoke-WebRequest -Uri $liveUrl -UseBasicParsing -TimeoutSec 8
    Write-Diag "Host /health/live HTTP $($liveResp.StatusCode)"
  } catch {
    Write-Diag "Host API $liveUrl is NOT reachable: $_" "ERROR"
    Print-FailureDiagnostics -Adb $Adb -Serial $DeviceId -Port $ApiPort
    exit 4
  }

  Write-Diag "Probing host API: $readyUrl"
  try {
    $readyResp = Invoke-WebRequest -Uri $readyUrl -UseBasicParsing -TimeoutSec 8
    Write-Diag "Host /health/ready HTTP $($readyResp.StatusCode) body=$($readyResp.Content)"
  } catch {
    Write-Diag "Host API $readyUrl returned error: $_" "ERROR"
    Print-FailureDiagnostics -Adb $Adb -Serial $DeviceId -Port $ApiPort
    exit 4
  }

  Write-Diag "Probing API from device through adb reverse..."
  $hasCurl = ((& $Adb -s $DeviceId shell "command -v curl" 2>$null) -join "").Trim()
  $hasToybox = ((& $Adb -s $DeviceId shell "command -v toybox" 2>$null) -join "").Trim()
  $deviceProbe = ""
  if ($hasCurl) {
    $deviceProbe = ((& $Adb -s $DeviceId shell "curl -sS -o /dev/null -w '%{http_code}' --max-time 6 http://127.0.0.1:$ApiPort/api/v1/health/live" 2>&1) -join " ").Trim()
  } elseif ($hasToybox) {
    $rawHttp = "GET /api/v1/health/live HTTP/1.0`r`nHost: 127.0.0.1`r`nConnection: close`r`n`r`n"
    $deviceProbe = (($rawHttp | & $Adb -s $DeviceId shell "toybox nc -w 5 127.0.0.1 $ApiPort" 2>&1) | Select-Object -First 1)
    if ($null -eq $deviceProbe) { $deviceProbe = "" }
    $deviceProbe = "$deviceProbe".Trim()
  } else {
    $deviceProbe = "NO_HTTP_TOOL"
  }
  Write-Diag "Device probe result: '$deviceProbe'"
  if ($deviceProbe -eq "NO_HTTP_TOOL" -or $deviceProbe -eq "") {
    Write-Diag "Shell HTTP probe unavailable or produced empty output (curl='$hasCurl', toybox='$hasToybox'); Flutter integration test will perform the authoritative HTTP check over adb reverse." "WARN"
  } elseif ($deviceProbe -notmatch "200") {
    Write-Diag "Device cannot reach http://127.0.0.1:$ApiPort/api/v1/health/live through adb reverse!" "ERROR"
    Print-FailureDiagnostics -Adb $Adb -Serial $DeviceId -Port $ApiPort
    exit 4
  }
}

# 5 & 6. Run Flutter integration tests while monitoring adb reverse in the SAME session.
# Note: The monitor records and REPORTS any drop honestly rather than hiding failures.
$logFile = Join-Path ([System.IO.Path]::GetTempPath()) "gvya-adb-reverse-watch-$PID.log"
if (Test-Path $logFile) { Remove-Item $logFile -Force }

$watchJob = Start-Job -ScriptBlock {
  param($AdbPath, $Serial, $Port, $LogPath)
  $drops = 0
  while ($true) {
    $ts = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
    $list = & $AdbPath -s $Serial reverse --list 2>&1
    $ok = (($list | ForEach-Object { "$_" }) -match [regex]::Escape("tcp:$Port tcp:$Port")).Count -gt 0
    if (-not $ok) {
      $drops++
      $state = (& $AdbPath -s $Serial get-state 2>&1) -join " "
      Add-Content -Path $LogPath -Value "[$ts] [DROP #$drops] adb reverse tcp:$Port disappeared! device_state='$state' raw='$($list -join '; ')'"
    }
    Start-Sleep -Seconds 3
  }
} -ArgumentList $Adb, $DeviceId, $ApiPort, $logFile

$testExit = 1
Push-Location $AppDir
try {
  Write-Diag "Running: flutter test $TestFile -d $DeviceId"
  flutter test $TestFile -d $DeviceId
  $testExit = $LASTEXITCODE
} finally {
  Pop-Location
  Stop-Job $watchJob -ErrorAction SilentlyContinue | Out-Null
  Remove-Job $watchJob -Force -ErrorAction SilentlyContinue | Out-Null
}

# 7. Post-test verification and diagnostics
$postRev = Test-ReverseMapping -Adb $Adb -Serial $DeviceId -Port $ApiPort
$dropEvents = if (Test-Path $logFile) { @(Get-Content $logFile) } else { @() }
Remove-Item $logFile -Force -ErrorAction SilentlyContinue

if ($dropEvents.Count -gt 0) {
  Write-Diag "WARNING: Detected $($dropEvents.Count) adb reverse drop event(s) during test run:" "WARN"
  $dropEvents | ForEach-Object { Write-Host "  $_" }
} else {
  Write-Diag "adb reverse mapping remained intact throughout the test run."
}

if (-not $postRev.Present) {
  Write-Diag "Post-test check: adb reverse mapping tcp:$ApiPort is MISSING!" "ERROR"
  Print-FailureDiagnostics -Adb $Adb -Serial $DeviceId -Port $ApiPort
}

if ($testExit -ne 0) {
  Write-Diag "Flutter integration tests FAILED (exit code $testExit)." "ERROR"
  Print-FailureDiagnostics -Adb $Adb -Serial $DeviceId -Port $ApiPort
  exit $testExit
}

if (-not $postRev.Present -or $dropEvents.Count -gt 0) {
  Write-Diag "Tests exited 0, but adb reverse instability was detected. Review warnings above." "WARN"
  exit 5
}

Write-Diag "Physical-device integration verification PASSED with stable adb reverse mapping."
exit 0
