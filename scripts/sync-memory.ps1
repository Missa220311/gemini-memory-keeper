param(
  [string]$Source = "$env:USERPROFILE\Downloads\gemini-memory-keeper\memory.md",
  [string[]]$Targets = @(
    "$env:USERPROFILE\.gemini\config\GEMINI.md",
    "$env:USERPROFILE\.gemini\GEMINI.md"
  ),
  [switch]$WhatIf
)

$ErrorActionPreference = 'Stop'

$StartMarker = '<!-- GEMINI-MEMORY-KEEPER:START -->'
$EndMarker = '<!-- GEMINI-MEMORY-KEEPER:END -->'
$Utf8NoBom = New-Object System.Text.UTF8Encoding $false

if (-not (Test-Path -LiteralPath $Source)) {
  Write-Error "找不到导出的记忆文件：$Source`n请先在浏览器扩展弹窗点击「导出 memory.md（给 Antigravity/CLI）」。"
  exit 1
}

$sourceContent = [System.IO.File]::ReadAllText($Source, $Utf8NoBom).Trim()
if ([string]::IsNullOrWhiteSpace($sourceContent)) {
  Write-Error "记忆文件为空：$Source"
  exit 1
}

$newBlock = "$StartMarker`n$sourceContent`n$EndMarker"
$pattern = "(?s)$([regex]::Escape($StartMarker)).*?$([regex]::Escape($EndMarker))"
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'

foreach ($target in $Targets) {
  $exists = Test-Path -LiteralPath $target
  if ($exists) {
    $existing = [System.IO.File]::ReadAllText($target, $Utf8NoBom)
    if ([regex]::IsMatch($existing, $pattern)) {
      $updated = [regex]::Replace($existing, $pattern, { param($m) $newBlock })
    } else {
      $trimmed = $existing.TrimEnd("`r", "`n")
      if ([string]::IsNullOrEmpty($trimmed)) {
        $updated = "$newBlock`n"
      } else {
        $updated = "$trimmed`n`n$newBlock`n"
      }
    }
  } else {
    $updated = "$newBlock`n"
  }

  if ($WhatIf) {
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host "[预览模式 -WhatIf] 目标文件：$target" -ForegroundColor Cyan
    Write-Host "状态：$(if ($exists) { '将备份原文件并更新标记块' } else { '文件不存在，将新建' })"
    Write-Host "--- 将写入的完整内容 ---"
    Write-Host $updated
    continue
  }

  $parentDir = Split-Path -Parent $target
  if ($parentDir -and -not (Test-Path -LiteralPath $parentDir)) {
    New-Item -ItemType Directory -Force -Path $parentDir | Out-Null
  }

  if ($exists) {
    $backupPath = "$target.bak-$stamp"
    Copy-Item -LiteralPath $target -Destination $backupPath -Force
    Write-Host "已备份原文件：$backupPath" -ForegroundColor DarkGray
  }

  [System.IO.File]::WriteAllText($target, $updated, $Utf8NoBom)
  Write-Host "已同步记忆到：$target" -ForegroundColor Green
}
