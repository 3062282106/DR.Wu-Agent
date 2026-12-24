$ErrorActionPreference = 'Stop'
$folder = Join-Path $env:LOCALAPPDATA 'DWScienceBot'
$config = Join-Path $folder 'credentials.xml'
if (-not (Test-Path -LiteralPath $config)) { throw 'Run setup.cmd first.' }
$lock = [System.Threading.Mutex]::new($false,'Local\DWScienceBotService')
try { $owned = $lock.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $owned = $true }
if (-not $owned) { exit 0 }
try {
    $credential = Import-Clixml -LiteralPath $config
    $entry = Join-Path $PSScriptRoot '..\src\bot.mjs'
    $node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
    # Honor an enabled Windows loopback proxy for Pi when no explicit environment is set.
    $net = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction SilentlyContinue
    if ($net.ProxyServer -match '^127\.0\.0\.1:(\d{1,5})$' -and (Get-Process -Name 'verge-mihomo' -ErrorAction SilentlyContinue)) {
        $env:DW_FEISHU_REFRESH_PROXY = 'http://' + $net.ProxyServer
    }
    if ($net.ProxyEnable -eq 1 -and !$env:HTTPS_PROXY -and !$env:HTTP_PROXY -and !$env:NODE_USE_ENV_PROXY -and
        $net.ProxyServer -match '^127\.0\.0\.1:(\d{1,5})$') {
        $env:HTTPS_PROXY = 'http://' + $net.ProxyServer
        $env:NODE_USE_ENV_PROXY = '1'
        $env:DW_WS_PROXY = $env:HTTPS_PROXY
        $env:NO_PROXY = 'localhost,127.0.0.1,open.feishu.cn,' + $env:NO_PROXY
    }
    $OutputEncoding = New-Object System.Text.UTF8Encoding($false)
    if ($PSVersionTable.PSEdition -eq 'Core') { $env:DW_POWERSHELL = Join-Path $PSHOME 'pwsh.exe' }
    # Pass via a private stdin pipe, never via command arguments or environment.
    $stopFile = Join-Path $folder 'stop-supervisor'
    if (Test-Path -LiteralPath $stopFile) { Remove-Item -LiteralPath $stopFile }
    if (Test-Path -LiteralPath (Join-Path $folder "daily-enabled")) { $env:DW_DAILY = "1" }
    $attempt = 0
    while ($true) {
        $started = [datetime]::UtcNow
        @($credential.UserName, $credential.GetNetworkCredential().Password) | & $node $entry
        $code = $LASTEXITCODE
        if ($code -in 0, 2 -or (Test-Path -LiteralPath $stopFile)) { break }
        if (([datetime]::UtcNow - $started).TotalMinutes -ge 5) { $attempt = 0 }
        $delay = @(2, 5, 10, 20, 40, 120)[[Math]::Min($attempt,5)]
        $attempt++
        for ($i = 0; $i -lt $delay; $i++) {
            if (Test-Path -LiteralPath $stopFile) { break }
            Start-Sleep -Seconds 1
        }
        if (Test-Path -LiteralPath $stopFile) { break }
    }
} finally {
    $lock.ReleaseMutex()
    $lock.Dispose()
}
exit $code
