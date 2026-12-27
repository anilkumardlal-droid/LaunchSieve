$ErrorActionPreference='Stop'
$win=$PSScriptRoot
$exe=Get-Item "$win/out/*-Setup.exe"
$manifest=(Get-Content "$win/out/SHA256SUMS.txt" -Raw).Trim()
$actual=(Get-FileHash $exe.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
if ($manifest -cne "$actual  $($exe.Name)") {throw 'Installer integrity check failed'}
Write-Host "Verified installer $actual ($($exe.Length) bytes). Signature status: $((Get-AuthenticodeSignature $exe.FullName).Status)"
$dest=Join-Path $env:LOCALAPPDATA 'Programs\LaunchSieve Preview'
if(Test-Path $dest){throw 'Requires a clean runner'}
Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,OSArchitecture | Format-List
$install=Start-Process $exe.FullName -ArgumentList '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-' -PassThru -Wait
if($install.ExitCode){throw "Install failed $($install.ExitCode)"}
$repair=Start-Process $exe.FullName -ArgumentList '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /SP-' -PassThru -Wait
if($repair.ExitCode){throw "Repair failed $($repair.ExitCode)"}
foreach($bin in @("node.exe","browser/chrome.exe","desktop.mjs","build/engine.js")){
 if((Get-FileHash "$dest/$bin").Hash -ne (Get-FileHash "$win/payload/$bin").Hash){throw "Mismatched payload $bin"}
}
$shortcuts=@([Environment]::GetFolderPath('DesktopDirectory'), [Environment]::GetFolderPath('Programs')) | ForEach-Object {Join-Path $_ 'LaunchSieve Preview.lnk'}
$shell=New-Object -ComObject WScript.Shell
foreach($file in $shortcuts){
 if(!(Test-Path $file)){throw "Missing shortcut $file"}
 $link=$shell.CreateShortcut($file)
 if($link.TargetPath -ne "$dest\node.exe" -or $link.Arguments -notlike '*desktop.mjs*'){throw 'Wrong shortcut target'}
 Write-Host "Verified shortcut $file"
}
Push-Location $dest
$oldPath=$env:PATH
try {
 $env:PATH="$env:WINDIR\System32;$env:WINDIR"
 & "$dest/node.exe" "$win/smoke.mjs"
 if($LASTEXITCODE){throw 'Installed runtime failed'}
} finally {
 $env:PATH=$oldPath
 Pop-Location
}
$un=Get-Item "$dest/unins*.exe"
$remove=Start-Process $un.FullName -ArgumentList '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART' -PassThru -Wait
if($remove.ExitCode){throw 'Uninstall failed'}
foreach($file in $shortcuts+@("$dest/node.exe","$dest/browser/chrome.exe","$dest/desktop.mjs")){
 if(Test-Path $file){throw "Uninstall left $file"}
}
Write-Host 'Install, packaged runtime, browser, reports, shutdown and uninstall verified'
