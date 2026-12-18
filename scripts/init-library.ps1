$ErrorActionPreference='Stop'
$env:DW_APP=(Import-Clixml -LiteralPath (Join-Path $env:LOCALAPPDATA 'DWScienceBot\credentials.xml')).UserName
try {
  & node.exe (Join-Path $PSScriptRoot 'init-library.mjs') @args
  if ($LASTEXITCODE -ne 0) {throw 'Library setup stopped. Inspect the previous status before retrying.'}
} finally {
  Remove-Item -LiteralPath Env:DW_APP -ErrorAction SilentlyContinue
}
