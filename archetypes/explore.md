---
title: "{{ replace .File.ContentBaseName "-" " " | title }}"
date: {{ now.Format "2006-01-02" }}
tags:
  - 实用教程
difficulty: 入门
duration: 约 5 分钟
# 把封面图或几秒短视频直接拖进当前目录，去掉下面注释即可启用：
# cover: cover.png
# video: demo.mp4
# 顶部直达入口链接（可选，方便读者一键打开官网或工具页）：
# links:
#   - name: 官方入口
#     url: https://example.com
description: 一句话说明这篇教程能解决什么问题。
---

## 1. 准备事项

- [ ] 准备条件 1
- [ ] 准备条件 2

## 2. 操作步骤

1. 第一步操作说明。
2. 第二步操作说明。

<!-- 插入截图（直接放进当前文件夹即可，支持点击全屏放大）： -->
<!-- ![步骤截图说明](step1.png) -->

<!-- 插入 3~15 秒短视频（直接放进当前文件夹即可循环播放）： -->
<!-- {{< clip src="demo.mp4" caption="操作演示（6秒）" >}} -->

## 3. 常见问题与注意事项

- 补充容易踩坑的点。
