param(
  [string]$Version = ((Get-Date -Format 'yyyyMMdd') + 'a')
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot

foreach ($page in @('index.html', 'survival.html')) {
  $pagePath = Join-Path $root $page
  if (Test-Path $pagePath) {
    $html = [IO.File]::ReadAllText($pagePath, [Text.Encoding]::UTF8)
    $html = [regex]::Replace($html, '((?:[a-z0-9-]+\.(?:css|js)|survival\.html)\?v=)[^"#&]+', ('${1}' + $Version))
    [IO.File]::WriteAllText($pagePath, $html, [Text.UTF8Encoding]::new($false))
  }
}

$survivalNode = Get-Command node -ErrorAction SilentlyContinue
if ($survivalNode -and (Test-Path (Join-Path $root 'tools/build-survival-data.mjs'))) {
  & $survivalNode.Source (Join-Path $root 'tools/build-survival-data.mjs')
  if ($LASTEXITCODE -ne 0) { throw '游戏史料索引生成失败。' }
}

"版本标记已更新完成（index.html + survival.html）：$Version"
