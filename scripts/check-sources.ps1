$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$base = 'https://open.feishu.cn/open-apis'
$catalog = Get-Content -LiteralPath (Join-Path $PSScriptRoot '..\docs\feishu-sources.json') -Raw -Encoding UTF8 | ConvertFrom-Json
function Read-FeishuMetadata($path) {
    Invoke-RestMethod -Method Get -Uri ($base + $path) -Headers $headers -MaximumRedirection 0 -TimeoutSec 12 -SkipHttpErrorCheck
}
function Test-FeishuSource($source) {
    $url = [uri]$source.url
    if ($url.Host -ne ([uri]$catalog.root.url).Host -or $url.AbsolutePath -notmatch '^/(wiki|docx)/([a-zA-Z0-9]+)$') { return 'invalid_url' }
    $kind = $Matches[1]
    $token = $Matches[2]
    if ($kind -eq 'wiki') {
        $wiki = Read-FeishuMetadata "/wiki/v2/spaces/get_node?token=$token"
        if ($wiki.code -ne 0) { return "wiki_error_$($wiki.code)" }
        if ($wiki.data.node.obj_type -ne 'docx') { return 'other_type' }
        $token = $wiki.data.node.obj_token
    }
    if ($token -notmatch '^[a-zA-Z0-9]+$') { return 'missing_id' }
    $doc = Read-FeishuMetadata "/docx/v1/documents/$token"
    if ($doc.code -ne 0) { return "doc_error_$($doc.code)" }
    $blocks = Read-FeishuMetadata "/docx/v1/documents/$token/blocks?page_size=1"
    if ($blocks.code -ne 0) { return "blocks_error_$($blocks.code)" }
    return 'readable'
}
try {
    $credential = Import-Clixml -LiteralPath (Join-Path $env:LOCALAPPDATA 'DWScienceBot\credentials.xml')
    $auth = Invoke-RestMethod -Uri "$base/auth/v3/tenant_access_token/internal" -Method Post -ContentType 'application/json' -MaximumRedirection 0 -TimeoutSec 12 -Body (@{app_id=$credential.UserName;app_secret=$credential.GetNetworkCredential().Password} | ConvertTo-Json -Compress)
    if (!$auth.tenant_access_token) { throw 'no token' }
    $headers = @{Authorization="Bearer $($auth.tenant_access_token)"}
    foreach ($source in @(@{id='root';url=$catalog.root.url}) + $catalog.sources) {
        try { $access = Test-FeishuSource $source } catch { $access = 'request_failed' }
        [pscustomobject]@{source=$source.id;app_access=$access}
        Start-Sleep -Milliseconds 220
    }
} catch { throw 'Unable to authenticate the configured Feishu app.' }
finally { $headers=$null; $auth=$null; $credential=$null }
