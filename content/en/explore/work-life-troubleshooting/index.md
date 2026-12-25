---
title: Everyday Network & Environment Quick Fixes (Sample Guide)
date: 2025-11-18
tags:
  - Troubleshooting
  - Productivity
difficulty: Beginner
duration: 3 min
description: Handy one-liner commands to flush DNS and locate processes holding a local port.
---

> Cross-year sample guide demonstrating copyable code blocks inside the tutorial drawer.

## 1. Flush DNS Cache on Windows

```powershell
ipconfig /flushdns
nslookup example.com
```

## 2. Find Which Process Uses a Local Port

```powershell
netstat -ano | findstr :8080
tasklist /FI "PID eq 12345"
```
