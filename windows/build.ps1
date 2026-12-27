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
if ((Get-AuthenticodeSignature $node).Status -ne 'Valid') {throw 'Runtime signature rejected'}
Copy-Item $node $payload
Copy-Item npm.cdx.json $payload
$version = node -p process.version
Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$version/LICENSE" -OutFile "$payload/node-LICENSE.txt"
# Pinned contributor build and upstream SHA256 from
# https://ungoogled-software.github.io/ungoogled-chromium-binaries/releases/windows/64bit/159.0.8154.112-1
$source = "https://github.com/ungoogled-software/ungoogled-chromium-windows/releases/download/159.0.8154.112-1.1/ungoogled-chromium_159.0.8154.112-1.1_windows_x64.zip"
Write-Host "Chromium snapshot $source"
$archive = Join-Path $win chromium.zip
curl.exe -fsSL --retry 3 $source -o $archive
if ($LASTEXITCODE) { throw 'Browser fetch failed' }
$hash = (Get-FileHash $archive).Hash
if($hash -ne '0605aabc71e05a580023bc660d07ba2bbc704c2605f641d955e35d01d27d311f'){throw 'Unexpected Chromium archive'}
"Chromium $source SHA256 $hash" | Set-Content "$payload/Browser-source.txt"
Write-Host "Snapshot SHA256 $hash"
New-Item -ItemType Directory -Path "$win/chrome-win" | Out-Null
tar.exe -xf $archive -C "$win/chrome-win"
if($LASTEXITCODE){ throw 'Chromium extraction failed' }
$chrome=Get-ChildItem "$win/chrome-win" -Filter chrome.exe -File -Recurse | Select-Object -First 1
if(!$chrome){throw 'Missing Chrome executable'}
Move-Item $chrome.Directory.FullName "$payload/browser"
Invoke-WebRequest "https://raw.githubusercontent.com/ungoogled-software/ungoogled-chromium/master/LICENSE" -OutFile "$payload/Ungoogled-LICENSE.txt"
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
Copy-Item npm.cdx.json "$win/out"
Copy-Item "$payload/Browser-source.txt" "$win/out"
$bytes = [IO.File]::ReadAllBytes($exe.FullName)
if ([BitConverter]::ToUInt16($bytes,([BitConverter]::ToInt32($bytes,60)+4)) -ne 0x8664) {throw 'Installer is not AMD64'}
$bytes = $null
$sha = (Get-FileHash $exe.FullName).Hash.ToLowerInvariant()
"$sha  $($exe.Name)" | Set-Content "$win/out/SHA256SUMS.txt" -Encoding ascii
Write-Host "Setup SHA256 $sha"
