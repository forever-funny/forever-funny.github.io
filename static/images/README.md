# 图标与图片资源

站点图标采用无字母的极简四角星芒几何图形，SVG 与 PNG/ICO 保持同一套坐标，改动后可重新生成：

```powershell
python scripts/gen-brand-assets.py
```

| 文件 | 用途 |
|------|------|
| `logo.svg` | 顶栏图标（浅色模式） |
| `logo-dark.svg` | 顶栏图标（深色模式） |
| `og.png` | 1200×630 社交分享图，由 `params.images` 引用 |
| 其他 | 正文插图，使用 `/images/xxx.png` 引用 |

Favicon 与 PWA 图标位于 `static/`（`favicon.svg`、`favicon.ico`、`favicon-16x16.png`、`favicon-32x32.png`、`apple-touch-icon.png`、`android-chrome-*.png`、`site.webmanifest`）。
