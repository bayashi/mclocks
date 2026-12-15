# Build a Store-oriented MSIX from the Tauri Windows release binary.
# Uses makeappx.exe (Windows SDK). Does not sign; Partner Center re-signs uploads.
#
# Env:
#   TAG - optional release tag like v0.0.1 (else reads package.json version)
#
# Output:
#   src-tauri/target/release/bundle/msix/mclocks_<version>_x64.msix

$ErrorActionPreference = "Stop"

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Set-Location $RepoRoot

function Get-MsixVersion([string]$raw) {
  $core = (($raw.TrimStart("v")) -split "[-+]")[0]
  $parts = @($core -split "\." | Where-Object { $_ -match "^\d+$" })
  if ($parts.Count -lt 3) {
    throw "version needs at least three numeric parts: $raw"
  }
  while ($parts.Count -lt 4) {
    $parts += "0"
  }
  # Store packages use a.b.c.0
  return "$($parts[0]).$($parts[1]).$($parts[2]).0"
}

if ($env:TAG) {
  $tagVersion = $env:TAG.TrimStart("v")
} else {
  $tagVersion = (Get-Content "package.json" -Raw | ConvertFrom-Json).version
}
$msixVersion = Get-MsixVersion $tagVersion
$displayVersion = ($tagVersion -split "[-+]")[0]

$releaseDir = Join-Path $RepoRoot "src-tauri\target\release"
$sourceExe = Join-Path $releaseDir "mclocks.exe"
if (-not (Test-Path $sourceExe)) {
  throw "mclocks.exe not found under $releaseDir (build first)"
}

$staging = Join-Path $RepoRoot "src-tauri\target\release\msix-staging"
Remove-Item -Recurse -Force $staging -ErrorAction Ignore
New-Item -ItemType Directory -Force -Path (Join-Path $staging "Assets") | Out-Null

Copy-Item $sourceExe (Join-Path $staging "mclocks.exe")
Get-ChildItem $releaseDir -Filter "*.dll" -ErrorAction Ignore |
  Copy-Item -Destination $staging -Force
$resources = Join-Path $releaseDir "resources"
if (Test-Path $resources) {
  Copy-Item -Recurse $resources (Join-Path $staging "resources")
}

$icons = Join-Path $RepoRoot "src-tauri\icons"
foreach ($name in @("StoreLogo.png", "Square44x44Logo.png", "Square150x150Logo.png")) {
  $from = Join-Path $icons $name
  if (-not (Test-Path $from)) {
    throw "missing MSIX asset: $from"
  }
  Copy-Item $from (Join-Path $staging "Assets\$name")
}

$manifestTemplate = Join-Path $PSScriptRoot "AppxManifest.xml"
if (-not (Test-Path $manifestTemplate)) {
  throw "missing $manifestTemplate"
}
$manifest = (Get-Content $manifestTemplate -Raw) -replace "__MSIX_VERSION__", $msixVersion
$manifestPath = Join-Path $staging "AppxManifest.xml"
$utf8 = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($manifestPath, $manifest, $utf8)

$makeappx = Get-ChildItem "C:\Program Files (x86)\Windows Kits\10\bin" -Recurse -Filter "makeappx.exe" -ErrorAction Ignore |
  Where-Object { $_.FullName -match "\\x64\\" } |
  Sort-Object FullName -Descending |
  Select-Object -First 1
if (-not $makeappx) {
  throw "makeappx.exe not found in Windows Kits (install Windows SDK)"
}

$msixDir = Join-Path $releaseDir "bundle\msix"
New-Item -ItemType Directory -Force -Path $msixDir | Out-Null
$msixPath = Join-Path $msixDir "mclocks_${displayVersion}_x64.msix"
& $makeappx.FullName pack /d $staging /p $msixPath /o
if ($LASTEXITCODE -ne 0) {
  throw "makeappx pack failed with exit code $LASTEXITCODE"
}
Write-Output "Created $msixPath (Identity Version=$msixVersion)"
