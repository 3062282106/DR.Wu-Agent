param([ValidateSet('On','Off')]$Login,[ValidateSet('On','Off')]$Daily)
$ErrorActionPreference = 'Stop'
$flag = Join-Path $env:LOCALAPPDATA 'DWScienceBot\daily-enabled'
$link = Join-Path ([Environment]::GetFolderPath('Startup')) 'DR-WU-Science.lnk'
if ($Login -eq 'On') {
    $shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut($link)
    $shortcut.TargetPath = (Get-Process -Id $PID).Path
    $shortcut.Arguments = '-NoProfile -WindowStyle Hidden -File "' + (Join-Path $PSScriptRoot 'start.ps1') + '"'
    $shortcut.WorkingDirectory = Split-Path $PSScriptRoot
    $shortcut.WindowStyle = 7
    $shortcut.Save()
}
if ($Login -eq 'Off' -and (Test-Path -LiteralPath $link)) { Remove-Item -LiteralPath $link }
if ($Daily -eq 'On') { Set-Content -LiteralPath $flag -Value '1' }
if ($Daily -eq 'Off' -and (Test-Path -LiteralPath $flag)) { Remove-Item -LiteralPath $flag }
[pscustomobject]@{Login=(Test-Path -LiteralPath $link);DailyAfterRestart=(Test-Path -LiteralPath $flag)}
