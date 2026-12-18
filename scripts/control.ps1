param([switch]$StopBot)
$dir = Join-Path $env:LOCALAPPDATA 'DWScienceBot'
$statusFile = Join-Path $dir 'status.json'
if (-not (Test-Path -LiteralPath $statusFile)) { Write-Output 'Not started'; exit 0 }
$state = Get-Content -LiteralPath $statusFile -Raw | ConvertFrom-Json
$active = Get-Process -Id $state.pid -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq 'node' }
if ($active -and ($active.StartTime.ToUniversalTime() -gt ([datetime]$state.updated).ToUniversalTime())) { $active = $null }
if ($StopBot -and $active) {
    $flag = Join-Path $dir ('stop-' + $state.pid)
    [IO.File]::WriteAllText($flag,'stop')
    if ($active.WaitForExit(5000)) { Remove-Item -LiteralPath $flag; Write-Output 'Stopped' }
    else { Write-Output 'Stop requested. Check status.cmd.' }
} else {
    if (-not $active) { Write-Output 'Not running. Last status:' }
    elseif (([datetime]::UtcNow - ([datetime]$state.updated).ToUniversalTime()).TotalSeconds -gt 50) { Write-Output 'Heartbeat expired. Last status:' }
    $state | ConvertTo-Json
}
