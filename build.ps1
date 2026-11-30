param(
  [string]$Version = ((Get-Date -Format 'yyyyMMdd') + 'a')
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$cssOrder = @('styles.css', 'animation.css', 'violence.css', 'dossier.css', 'theme.css', 'ai-help.css', 'music.css', 'sidebar.css', 'surfaces.css', 'survival-portal.css', 'theme-landscapes.css', 'polish.css', 'stage-bg.css')
$jsOrder = @('data.js', 'violence.js', 'dossier.js', 'event-readings.js', 'app.js', 'animation.js', 'theme.js', 'stage-bg.js', 'ai-help.js', 'music.js', 'sidebar.js', 'ui-sound.js', 'polish.js')

$css = foreach ($file in $cssOrder) {
  "/* ===== $file ===== */"
  [IO.File]::ReadAllText((Join-Path $root $file), [Text.Encoding]::UTF8)
}
[IO.File]::WriteAllText((Join-Path $root 'bundle.css'), ($css -join "`n"), [Text.UTF8Encoding]::new($false))

$js = foreach ($file in $jsOrder) {
  "/* ===== $file ===== */"
  [IO.File]::ReadAllText((Join-Path $root $file), [Text.Encoding]::UTF8)
}
[IO.File]::WriteAllText((Join-Path $root 'bundle.js'), ($js -join ";`n"), [Text.UTF8Encoding]::new($false))

$htmlPath = Join-Path $root 'index.html'
$html = [IO.File]::ReadAllText($htmlPath, [Text.Encoding]::UTF8)
$html = [regex]::Replace($html, '<link rel="stylesheet" href="(?:styles|animation|violence|dossier|theme|ai-help|music|polish|bundle)\.css(?:\?[^\"]*)?"[ \t]*/?>', '')
$html = [regex]::Replace($html, '<script src="(?:data|violence|dossier|event-readings|app|animation|theme|ai-help|music|ui-sound|polish|bundle)\.js(?:\?[^\"]*)?"(?: defer)?></script>', '')

$bootstrap = @'
<script data-theme-bootstrap>
(()=>{'use strict';const r=document.documentElement,ids=['mural','paper','jade','blue','night','amber','frost','cyber','pets'],qs=['ultra','high','balanced','saver'],ds=['concise','standard','immersive'],fs=['compact','normal','comfort','large'],st=['editorial','classic','modern'];let t='mural',q='high',bg='normal',tx='on',d='standard',f='normal',s='editorial',c='natural',a='dotted',m='full';try{const p=JSON.parse(localStorage.getItem('qi-ui-prefs-v1')||'null');if(p){if(ids.includes(p.theme))t=p.theme;if(qs.includes(p.quality))q=p.quality;if(['subtle','normal','vivid'].includes(p.bgIntensity))bg=p.bgIntensity;if(['on','off'].includes(p.texture))tx=p.texture;if(ds.includes(p.density))d=p.density;if(fs.includes(p.fontScale))f=p.fontScale;if(st.includes(p.fontStyle))s=p.fontStyle;if(['natural','high'].includes(p.contrast))c=p.contrast;if(['dotted','clean'].includes(p.annotations))a=p.annotations;if(['full','calm','off'].includes(p.motion))m=p.motion;}const saved=localStorage.getItem('qi-ui-theme');if(ids.includes(saved))t=saved;if(!p?.fontScale&&localStorage.getItem('qi-large-text')==='true')f='large';}catch{}r.dataset.uiTheme=t;r.dataset.uiQuality=q;r.dataset.uiBg=bg;r.dataset.uiTexture=tx;r.dataset.uiDensity=d;r.dataset.uiFontScale=f;r.dataset.uiFontStyle=s;r.dataset.uiContrast=c;r.dataset.uiAnnotations=a;r.dataset.uiMotion=m;if(f==='large')r.classList.add('reading-large');})();
</script>
'@
$bootstrapPattern = '(?s)<script data-theme-bootstrap>.*?</script>[ \t]*\r?\n?'
if ([regex]::IsMatch($html, $bootstrapPattern)) {
  $html = [regex]::Replace($html, $bootstrapPattern, $bootstrap)
} else {
  $html = [regex]::new('(?m)^(  <title>.*</title>)[ \t]*\r?$').Replace($html, ('$1' + "`n" + $bootstrap.TrimEnd() + "`n"), 1)
}

$resources = "<link rel=`"stylesheet`" href=`"bundle.css?v=$Version`">`n<script src=`"bundle.js?v=$Version`" defer></script>`n"
$html = $html.Replace('</head>', "$resources</head>")
$html = [regex]::Replace($html, '((?:survival|lecture-stone|webpage/index)\.html\?v=)[^"#]+', ('${1}' + $Version))
[IO.File]::WriteAllText($htmlPath, $html, [Text.UTF8Encoding]::new($false))

$survivalHtmlPath = Join-Path $root 'survival.html'
$survivalHtml = [IO.File]::ReadAllText($survivalHtmlPath, [Text.Encoding]::UTF8)
$survivalHtml = [regex]::Replace($survivalHtml, '(survival(?:\.css|-game-data\.js|-engine\.js|-hazards\.js|-audio\.js|\.js)\?v=)[^"#]+', ('${1}' + $Version))
[IO.File]::WriteAllText($survivalHtmlPath, $survivalHtml, [Text.UTF8Encoding]::new($false))

foreach ($page in @('survival.html', 'lecture-stone.html', 'webpage/index.html')) {
  $pagePath = Join-Path $root $page
  $pageHtml = [IO.File]::ReadAllText($pagePath, [Text.Encoding]::UTF8)
  $pageHtml = [regex]::Replace($pageHtml, '((?:theme(?:-landscapes)?\.css|theme\.js|surfaces\.css|polish\.css|stage-bg\.(?:css|js)|ai-help\.(?:css|js))\?v=)[^"#]+', ('${1}' + $Version))
  [IO.File]::WriteAllText($pagePath, $pageHtml, [Text.UTF8Encoding]::new($false))
}

$survivalNode = Get-Command node -ErrorAction SilentlyContinue
if ($survivalNode) {
  & $survivalNode.Source (Join-Path $root 'tools/build-survival-data.mjs')
  if ($LASTEXITCODE -ne 0) { throw '游戏史料索引生成失败。' }
} elseif (-not (Test-Path (Join-Path $root 'survival-game-data.js'))) {
  throw '缺少游戏史料索引；请安装Node.js后运行tools/build-survival-data.mjs。'
} else {
  Write-Warning '未找到Node.js，沿用仓库中已生成的survival-game-data.js。'
}

"构建完成：bundle.css / bundle.js 与 survival-game-data.js，版本 $Version"
