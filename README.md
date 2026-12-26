# 个人站点内容维护指南

## 栏目定位

| 栏目 | 路径 | 定位与特色 |
|---|---|---|
| **首页** | `/` | 时间线速览、快捷标签直达、探索与沉淀最新入口 |
| **时间线** | `/timeline/` | 个人简介 + 按年份切换的经历时间线（数据在 `data/timeline_zh.yaml` / `data/timeline_en.yaml`） |
| **探索** | `/explore/` | 实用教程库（图文 / 几秒短视频 / 直达外链 / 步骤勾选 / 一键复制分享链接），默认按「时间 → 标签」分组 |
| **沉淀** | `/blog/` | 精选好文与书单阅读室（作者来源 / 原文外链 / 精选筛选 / 核心摘录 / 字号调节 / 目录速跳），默认按「时间 → 标签」分组 |

---

## 日常快速新增内容

在仓库根目录的 CMD 窗口执行一键脚本，按提示输入标题和标签即可自动生成带注释的模板：

```cmd
new-post.cmd
```

也可以直接传参一步生成：

```cmd
REM 1. 新增一篇「探索」教程（自动建文件夹，图片和短视频直接拖进去即可）
new-post.cmd -Type explore -Slug setup-cursor -Title "Cursor 高效配置教程" -Tags "AI 工具,实用教程"

REM 2. 新增一篇「沉淀」精选好文
new-post.cmd -Type archive -Slug deep-work-notes -Title "深度工作精读笔记" -Tags "思考,工作方法" -SourceUrl "https://example.com"
```

### 「探索」教程放图片、短视频和外链的方式

每篇教程是一个独立文件夹（例如 `content/zh-cn/explore/register-gmail/`）：

```text
content/zh-cn/explore/register-gmail/
├── index.md      # 教程正文
├── cover.png     # 可选：卡片封面图（在 front matter 写 cover: cover.png）
├── step1.png     # 截图：正文直接写 ![说明](step1.png)，点击可全屏放大
└── demo.mp4      # 短视频：正文写 {{< clip src="demo.mp4" caption="演示（6秒）" >}}
```

- 在 front matter 中加 `links:` 列表，教程顶部就会自动出现**直达入口胶囊**。
- 正文写 `- [ ] 步骤内容` 会自动变成读者可直接勾选的**互动清单**。

### 「沉淀」好文常用字段

每篇沉淀是 `content/zh-cn/blog/` 下的单个 `.md` 文件，支持以下字段：

- `tags`：标签列表（决定「时间 → 标签」二级分组与筛选）
- `author` / `source` / `sourceUrl`：作者、来源与原文直达外链
- `featured: true`：标记为「精选」（可在列表页一键开启「仅看精选」）
- `takeaways`：2~3 条核心摘录，会高亮展示在文章顶部，方便日后快速复习

### 「时间线」补充年度事件

直接编辑 [data/timeline_zh.yaml](data/timeline_zh.yaml)（英文为 [data/timeline_en.yaml](data/timeline_en.yaml)），按年份增删 `events` 即可。

---

## 本地预览与发布检查

```cmd
REM 本地实时预览（http://localhost:1313/；如端口受限可加 --port 14141）
serve-local.cmd

REM 生产构建 + 断链检查
hugo --minify --cleanDestinationDir
node scripts/check-links.mjs public
```
