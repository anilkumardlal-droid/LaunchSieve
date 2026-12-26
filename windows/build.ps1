$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$win = $PSScriptRoot
$payload = Join-Path $win payload
New-Item -ItemType Directory -Path $payload | Out-Null
# The Windows runner is ephemeral. Only the compiled app and its production graph ship.
npm prune --omit=dev --ignore-scripts
if ($LASTEXITCODE) { throw 'Production dependency preparation failed' }
Copy-Item -Recurse build,node_modules,package.json,LICENSE,NOTICE.md,SECURITY.md,windows/desktop.mjs $payload
$node = (Get-Command node.exe).Source
Copy-Item $node $payload
$version = node -p process.version
Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$version/LICENSE" -OutFile "$payload/node-LICENSE.txt"
# Use an open Chromium snapshot rather than redistributing branded Chrome.
$bucket = "https://storage.googleapis.com/chromium-browser-snapshots/Win_x64"
$revision = '1782551'
if($revision -notmatch '^\d+$'){ throw 'Expected numeric Chromium revision' }
$source = "$bucket/$revision/chrome-win.zip"
Write-Host "Chromium snapshot $source"
$archive = Join-Path $win chromium.zip
curl.exe -fsSL --retry 3 $source -o $archive
if ($LASTEXITCODE) { throw 'Browser fetch failed' }
$hash = (Get-FileHash $archive).Hash
if($hash -ne 'B31674F9E0C7664BC62C72AA05DD9760983A312A69E4B4C8F1742360172F8B1D'){throw 'Unexpected Chromium archive'}
"Chromium $source SHA256 $hash" | Set-Content "$payload/Browser-source.txt"
Write-Host "Snapshot SHA256 $hash"
tar.exe -xf $archive -C $win
if($LASTEXITCODE){ throw 'Chromium extraction failed' }
Move-Item "$win/chrome-win" "$payload/browser"
$env:CHROME_PATH = "$payload/browser/chrome.exe"
$compiler = Join-Path $win is.exe
$tool = 'https://github.com/jrsoftware/issrc/releases/download/is-7_1_1/innosetup-7.1.1-x64.exe'
curl.exe -fsSL --retry 2 $tool -o $compiler
if ($LASTEXITCODE) {throw 'Compiler download failed'}
if ((Get-AuthenticodeSignature $compiler).Status -ne 'Valid') {throw 'Compiler signature rejected'}
$setup = Start-Process $compiler -ArgumentList '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP- /DIR=C:\LSCompiler' -PassThru -Wait
if ($setup.ExitCode) {throw 'Compiler setup failed'}
node windows/credits.mjs
if($LASTEXITCODE){throw "Browser credit check failed"}
& C:\LSCompiler\ISCC.exe /Q "$win/LaunchSieve.iss"
if ($LASTEXITCODE) {throw 'Compilation failed'}

$exe = Get-Item "$win/out/*-Setup.exe"
$bytes = [IO.File]::ReadAllBytes($exe.FullName)
if ([BitConverter]::ToUInt16($bytes,([BitConverter]::ToInt32($bytes,60)+4)) -ne 0x8664) {throw 'Installer is not AMD64'}
$bytes = $null
$sha = (Get-FileHash $exe.FullName).Hash.ToLowerInvariant()
"$sha  $($exe.Name)" | Set-Content "$win/out/SHA256SUMS.txt" -Encoding ascii
Write-Host "Setup SHA256 $sha"
