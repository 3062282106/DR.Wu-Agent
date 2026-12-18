$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$folder = Join-Path $env:LOCALAPPDATA 'DWScienceBot'
$config = Join-Path $folder 'credentials.xml'
$start = Join-Path $PSScriptRoot 'start.ps1'
$script:done = $false
$form = New-Object System.Windows.Forms.Form
$form.Text = '达尔肤科传 | 连接飞书'
$form.Font = New-Object System.Drawing.Font('Microsoft YaHei UI',10)
$form.ClientSize = New-Object System.Drawing.Size(520,350)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
function Add-SetupField($type,$caption,$x,$y,$width,$height) {
    $item = New-Object ("System.Windows.Forms."+$type)
    $item.Text = $caption
    $item.SetBounds($x,$y,$width,$height)
    $form.Controls.Add($item)
    return $item
}
$heading = Add-SetupField Label '在飞书开发者后台打开新应用的「凭证与基础信息」' 24 22 470 28
$null = Add-SetupField Label 'App ID' 24 64 460 22
$appid = Add-SetupField TextBox '' 24 88 470 30
$null = Add-SetupField Label 'App Secret' 24 132 460 22
$secret = Add-SetupField TextBox '' 24 156 470 30
$secret.UseSystemPasswordChar = $true
$note = Add-SetupField Label "仅与飞书官方接口验证。凭证由当前 Windows 账户加密保存。启动后只响应私聊里的 /ping 或「接入测试」。" 24 205 470 70
$note.ForeColor = [Drawing.Color]::DimGray
$cancel = Add-SetupField Button '取消' 225 285 90 40
$submit = Add-SetupField Button '验证并启动' 330 285 164 40
$submit.BackColor = [Drawing.Color]::FromArgb(10,101,107)
$submit.ForeColor = [Drawing.Color]::White
$form.AcceptButton = $submit
$form.CancelButton = $cancel
$cancel.Add_Click({$form.Close()})
$submit.Add_Click({
    if ($script:done) { $form.Close(); return }
    $id = $appid.Text.Trim()
    $key = $secret.Text.Trim()
    $note.ForeColor = [Drawing.Color]::Firebrick
    if ($id -notmatch '^cli_[A-Za-z0-9]+$' -or $key -notmatch '^\S+$') {
        $note.Text = '请检查 App ID（cli_ 开头）和 App Secret 是否填写完整。'
        return
    }
    $submit.Enabled = $false
    $submit.Text = '正在验证…'
    $form.Refresh()
    try {
        $mutex = [System.Threading.Mutex]::new($false,'Local\DWScienceBotService')
        try { $free = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $free = $true }
        if ($free) { $mutex.ReleaseMutex() }
        $mutex.Dispose()
        if (-not $free) { $note.Text = '本机机器人已在运行，请先运行 stop.cmd 再修改凭证。'; return }
        $body = @{app_id=$id;app_secret=$key} | ConvertTo-Json -Compress
        $res = Invoke-RestMethod -Method Post -Uri 'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal' -ContentType 'application/json' -Body $body -MaximumRedirection 0 -TimeoutSec 12
        if ($res.code -ne 0 -or -not $res.tenant_access_token) { $note.Text = '飞书未通过验证，请检查是否使用同一自建应用的凭证。'; return }
        $res = $null
        $s = ConvertTo-SecureString -String $key -AsPlainText -Force
        $credential = [System.Management.Automation.PSCredential]::new($id,$s)
        [void][IO.Directory]::CreateDirectory($folder)
        $credential | Export-Clixml -LiteralPath $config
        $secret.Clear()
        Start-Process -FilePath (Get-Process -Id $PID).Path -ArgumentList ('-NoProfile -ExecutionPolicy RemoteSigned -File "'+$start+'"') -WindowStyle Hidden
        $script:done = $true
        $appid.Enabled = $false
        $secret.Enabled = $false
        $cancel.Visible = $false
        $note.ForeColor = [Drawing.Color]::DarkCyan
        $note.Text = '凭证验证成功，正在建立长连接。请等待连接结果。'
        $submit.Text = '关闭'
        $script:since = [DateTime]::UtcNow.AddSeconds(-1)
        $timer.Start()
    } catch {
        $note.Text = '验证或启动失败。请检查网络、凭证和项目安装状态后重试。'
    } finally {
        $key = $null
        $body = $null
        $submit.Enabled = $true
        if (-not $script:done) { $submit.Text = '验证并启动' }
    }
})
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 800
$timer.Add_Tick({
    try {
        $status = Get-Content -Raw -LiteralPath (Join-Path $folder 'status.json') | ConvertFrom-Json
        if (([datetime]$status.updated).ToUniversalTime() -ge $script:since) {
            if ($status.connection -eq 'connected') {
                $note.Text = '长连接已建立。现在可在飞书开发者后台保存事件和回调的长连接订阅。关闭此窗口后服务继续运行。'
                $timer.Stop()
                return
            }
        }
    } catch {}
    if (([DateTime]::UtcNow - $script:since).TotalSeconds -gt 28) {
        $timer.Stop()
        $note.ForeColor = [Drawing.Color]::Firebrick
        $note.Text = '凭证已保存，但尚未确认长连接。请运行 status.cmd 查看状态。'
    }
})
$form.Add_Shown({$form.Activate(); $appid.Focus()})
try { [void]$form.ShowDialog() } finally { $timer.Dispose(); $secret.Clear(); $form.Dispose() }
