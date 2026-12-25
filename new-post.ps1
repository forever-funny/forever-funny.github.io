<#
.SYNOPSIS
  一键新增「探索（教程）」「沉淀（好文）」内容或生成时间线片段。
.EXAMPLE
  .\new-post.ps1
  .\new-post.ps1 -Type explore -Slug setup-gmail -Title "如何注册 Gmail" -Tags "账号工具,实用教程"
  .\new-post.ps1 -Type archive -Slug good-essay -Title "一篇好文摘录" -Tags "思考,生活" -SourceUrl "https://example.com"
#>
param(
    [ValidateSet('', 'explore', 'archive', 'timeline')]
    [string]$Type = '',
    [string]$Slug = '',
    [string]$Title = '',
    [string]$Tags = '',
    [string]$SourceUrl = '',
    [ValidateSet('zh-cn', 'en')]
    [string]$Lang = 'zh-cn'
)

$ErrorActionPreference = 'Stop'
$Root = $PSScriptRoot
$Today = Get-Date -Format 'yyyy-MM-dd'

if (-not $Type) {
    Write-Host ""
    Write-Host "请选择要新增的内容类型：" -ForegroundColor Cyan
    Write-Host "  [1] 探索（实操教程：自动建目录，图片/短视频直接拖进去即可）"
    Write-Host "  [2] 沉淀（好文收藏/阅读笔记：单个 Markdown 文件）"
    Write-Host "  [3] 时间线（打印 YAML 片段，粘贴到 data/timeline_zh.yaml）"
    $choice = Read-Host "输入数字 (1/2/3)"
    switch ($choice.Trim()) {
        '1' { $Type = 'explore' }
        '2' { $Type = 'archive' }
        '3' { $Type = 'timeline' }
        default { Write-Error "无效选择，请重新运行并输入 1、2 或 3。"; exit 1 }
    }
}

if ($Type -eq 'timeline') {
    $yr = Read-Host "年份（默认 $(Get-Date -Format 'yyyy')）"
    if (-not $yr) { $yr = Get-Date -Format 'yyyy' }
    $ym = Read-Host "年月（例如 $yr.06）"
    if (-not $ym) { $ym = Get-Date -Format 'yyyy.MM' }
    if (-not $Title) { $Title = Read-Host "事件标题" }
    $tag = Read-Host "标签（如 工作/生活/学习/里程碑）"
    if (-not $tag) { $tag = "个人" }
    $summary = Read-Host "一句话简介"

    $snippet = @"
    - date: "$ym"
      title: "$Title"
      tag: "$tag"
      summary: "$summary"
      highlights:
        - "关键要点 1"
"@
    $file = if ($Lang -eq 'en') { Join-Path $Root 'data\timeline_en.yaml' } else { Join-Path $Root 'data\timeline_zh.yaml' }
    Write-Host "`n请将下方片段粘贴到 $file 对应年份的 events: 下方：`n" -ForegroundColor Green
    Write-Host $snippet -ForegroundColor Yellow
    exit 0
}

if (-not $Title) { $Title = Read-Host "标题" }
if (-not $Slug) {
    $Slug = Read-Host "英文目录/文件名 slug（如 register-gmail，仅用小写字母/数字/短横线）"
}
$Slug = ($Slug.Trim().ToLower() -replace '[^a-z0-9\-]+', '-').Trim('-')
if (-not $Slug) {
    $Slug = "post-$(Get-Date -Format 'yyyyMMdd-HHmm')"
}

if (-not $Tags) {
    $defaultTags = if ($Type -eq 'explore') { '实用教程' } else { '思考' }
    $Tags = Read-Host "标签（多个用英文逗号分隔，默认：$defaultTags）"
    if (-not $Tags) { $Tags = $defaultTags }
}
$tagLines = ($Tags -split '[,，]' | ForEach-Object { $_.Trim() } | Where-Object { $_ } | ForEach-Object { "  - $_" }) -join "`n"

if ($Type -eq 'explore') {
    $dir = Join-Path $Root "content\$Lang\explore\$Slug"
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $target = Join-Path $dir 'index.md'
    if (Test-Path $target) {
        Write-Error "文件已存在：$target"
        exit 1
    }
    $content = @"
---
title: "$Title"
date: $Today
tags:
$tagLines
difficulty: 入门
duration: 约 5 分钟
# 封面图或几秒短视频直接放进当前文件夹后，取消下面注释即可：
# cover: cover.png
# video: demo.mp4
# 顶部直达外链（可选）：
# links:
#   - name: 官网入口
#     url: https://example.com
description: 一句话概括这篇教程解决的问题。
---

## 1. 准备清单

- [ ] 准备条件 1
- [ ] 准备条件 2

## 2. 操作步骤

1. 第一步说明。
2. 第二步说明。

<!-- 放截图到当前目录即可点击放大： ![截图说明](step1.png) -->
<!-- 放短视频到当前目录即可循环播放： {{< clip src="demo.mp4" caption="演示视频" >}} -->

## 3. 避坑提示

- 补充常见注意事项。
"@
    [System.IO.File]::WriteAllText($target, $content, (New-Object System.Text.UTF8Encoding $false))
    Write-Host "`n已创建教程目录：$dir" -ForegroundColor Green
    Write-Host "正文文件：$target" -ForegroundColor Cyan
    Write-Host "提示：截图和几秒短视频（.png/.jpg/.mp4）直接拖进这个文件夹就能在文章里按文件名引用。" -ForegroundColor Yellow
} else {
    if (-not $SourceUrl) {
        $SourceUrl = Read-Host "原文链接（可选，原创或书单可直接回车跳过）"
    }
    $author = Read-Host "作者（可选，直接回车跳过）"
    $source = Read-Host "来源/专栏名（可选，如 精读摘录）"

    $dir = Join-Path $Root "content\$Lang\blog"
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $target = Join-Path $dir "$Slug.md"
    if (Test-Path $target) {
        Write-Error "文件已存在：$target"
        exit 1
    }
    $sourceUrlLine = if ($SourceUrl) { "sourceUrl: $SourceUrl" } else { "# sourceUrl: https://example.com" }
    $content = @"
---
title: "$Title"
date: $Today
tags:
$tagLines
author: "$author"
source: "$source"
$sourceUrlLine
featured: false
description: 一句话概括为什么这篇文章值得留下来重读。
takeaways:
  - 核心摘录或收获 1
  - 核心摘录或收获 2
---

## 核心要点

在这里记录原文精华、摘录段落或你的思考。

## 启发与笔记

- 可以落地的想法或延伸阅读。
"@
    [System.IO.File]::WriteAllText($target, $content, (New-Object System.Text.UTF8Encoding $false))
    Write-Host "`n已创建沉淀文章：$target" -ForegroundColor Green
}
