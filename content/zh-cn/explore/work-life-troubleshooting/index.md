---
title: 工作与生活中常见网络和环境问题速查（示例教程）
date: 2025-11-18
tags:
  - 问题排查
  - 效率工具
difficulty: 入门
duration: 约 3 分钟
description: 整理 DNS 刷新、端口占用排查与 Git 代理重置等高频小命令，打开即可一键复制解决（跨年份示例）。
---

> 本篇为跨年份纯文本实用教程示例，展示抽屉内**代码块一键复制**与步骤排查清单。

## 1. Windows 刷新 DNS 与检查连通性

遇到刚改完域名解析或网页打不开时，先清理本机 DNS 缓存并测试解析：

```powershell
ipconfig /flushdns
nslookup example.com
```

## 2. 快速查出谁占用了本地端口

启动本地服务提示端口被占用时（例如 `1313` 或 `8080`），直接定位进程并按需结束：

```powershell
netstat -ano | findstr :8080
tasklist /FI "PID eq 12345"
```

## 3. 排查自检清单

- [ ] 确认代理软件的系统代理或 TUN 模式是否冲突
- [ ] 换用无痕窗口排除浏览器缓存与插件干扰
- [ ] 重试前先用上面命令确认解析与端口状态
