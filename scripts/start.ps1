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
    if ($net.ProxyEnable -eq 1 -and !$env:HTTPS_PROXY -and !$env:HTTP_PROXY -and !$env:NODE_USE_ENV_PROXY -and
        $net.ProxyServer -match '^127\.0\.0\.1:(\d{1,5})$') {
        $env:HTTPS_PROXY = 'http://' + $net.ProxyServer
        $env:NODE_USE_ENV_PROXY = '1'
        $env:NO_PROXY = 'localhost,127.0.0.1,.feishu.cn,.ncbi.nlm.nih.gov,.ebi.ac.uk,api.openalex.org,' + $env:NO_PROXY
    }
    $OutputEncoding = New-Object System.Text.UTF8Encoding($false)
    if ($PSVersionTable.PSEdition -eq 'Core') { $env:DW_POWERSHELL = Join-Path $PSHOME 'pwsh.exe' }
    # Pass via a private stdin pipe, never via command arguments or environment.
    @($credential.UserName, $credential.GetNetworkCredential().Password) | & $node $entry
    $code = $LASTEXITCODE
} finally {
    $lock.ReleaseMutex()
    $lock.Dispose()
}
exit $code
