#!/usr/bin/env node
/**
 * 一键新增「探索（教程）」「沉淀（好文）」内容或生成时间线片段。
 * 由仓库根目录 new-post.cmd 调用，亦可直接执行：node scripts/new-post.mjs
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const now = new Date();
const pad2 = (n) => String(n).padStart(2, '0');
const YEAR = String(now.getFullYear());
const MONTH = pad2(now.getMonth() + 1);
const DAY = pad2(now.getDate());
const TODAY = `${YEAR}-${MONTH}-${DAY}`;
const STAMP = `${YEAR}${MONTH}${DAY}-${pad2(now.getHours())}${pad2(now.getMinutes())}`;

const COLOR = {
  reset: '\x1b[0m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
};
const paint = (c, text) => (output.isTTY ? `${COLOR[c]}${text}${COLOR.reset}` : text);

function printHelp() {
  console.log(`
用法：
  new-post.cmd
  new-post.cmd -Type explore -Slug setup-cursor -Title "Cursor 高效配置教程" -Tags "AI 工具,实用教程"
  new-post.cmd -Type archive -Slug deep-work-notes -Title "深度工作精读笔记" -Tags "思考,工作方法" -SourceUrl "https://example.com"

支持参数（同时兼容 --kebab-case 与 -PascalCase，大小写不敏感）：
  -Type, --type           explore | archive | timeline
  -Slug, --slug           英文目录/文件名（如 setup-gmail）
  -Title, --title         标题
  -Tags, --tags           标签（多个用英文或中文逗号分隔）
  -SourceUrl, --source-url 沉淀原文外链（可选）
  -Author, --author       沉淀作者（可选）
  -Source, --source       沉淀来源/专栏名（可选）
  -Lang, --lang           zh-cn（默认）| en
  -h, --help, /?          显示帮助
`.trim());
}

function parseArgs(argv) {
  const opts = {
    type: '',
    slug: '',
    title: '',
    tags: '',
    sourceUrl: '',
    author: '',
    source: '',
    lang: 'zh-cn',
    help: false,
  };

  const aliasMap = {
    type: 'type',
    t: 'type',
    slug: 'slug',
    s: 'slug',
    title: 'title',
    tags: 'tags',
    sourceurl: 'sourceUrl',
    'source-url': 'sourceUrl',
    author: 'author',
    source: 'source',
    lang: 'lang',
    l: 'lang',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const raw = argv[i];
    if (raw === '-h' || raw === '--help' || raw === '/?' || raw === '/h') {
      opts.help = true;
      continue;
    }
    if (raw.startsWith('-')) {
      const stripped = raw.replace(/^-+/, '');
      const eqIdx = stripped.indexOf('=');
      let keyPart = stripped;
      let valPart = null;
      if (eqIdx !== -1) {
        keyPart = stripped.slice(0, eqIdx);
        valPart = stripped.slice(eqIdx + 1);
      }
      const mapped = aliasMap[keyPart.toLowerCase()];
      if (!mapped) {
        console.error(paint('red', `[错误] 未知参数：${raw}`));
        printHelp();
        process.exit(1);
      }
      if (valPart === null) {
        if (i + 1 >= argv.length) {
          console.error(paint('red', `[错误] 参数 ${raw} 缺少取值。`));
          process.exit(1);
        }
        valPart = argv[++i];
      }
      opts[mapped] = valPart;
    }
  }
  return opts;
}

function escapeYaml(str) {
  return String(str ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"');
}

function sanitizeSlug(raw) {
  const cleaned = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `post-${STAMP}`;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  opts.type = opts.type.trim().toLowerCase();
  opts.lang = opts.lang.trim().toLowerCase() || 'zh-cn';

  if (opts.type && !['explore', 'archive', 'timeline'].includes(opts.type)) {
    console.error(paint('red', `[错误] 无效的 -Type 值：${opts.type}（仅支持 explore / archive / timeline）`));
    process.exit(1);
  }
  if (!['zh-cn', 'en'].includes(opts.lang)) {
    console.error(paint('red', `[错误] 无效的 -Lang 值：${opts.lang}（仅支持 zh-cn / en）`));
    process.exit(1);
  }

  const isOneLiner = Boolean(opts.type && opts.type !== 'timeline' && opts.title && opts.slug);
  let rl = null;
  let pipedLines = null;
  const ask = async (promptText) => {
    if (input.isTTY) {
      if (!rl) rl = createInterface({ input, output });
      const answer = await rl.question(promptText);
      return answer.trim();
    }
    if (pipedLines === null) {
      const chunks = [];
      for await (const chunk of input) chunks.push(chunk);
      pipedLines = Buffer.concat(chunks).toString('utf8').split(/\r?\n/);
    }
    output.write(promptText);
    const next = pipedLines.shift() ?? '';
    output.write(`${next}\n`);
    return next.trim();
  };

  try {
    if (!opts.type) {
      console.log('');
      console.log(paint('cyan', '请选择要新增的内容类型：'));
      console.log('  [1] 探索（实操教程：自动建目录，图片/短视频直接拖进去即可）');
      console.log('  [2] 沉淀（好文收藏/阅读笔记：单个 Markdown 文件）');
      console.log('  [3] 时间线（打印 YAML 片段，粘贴到 data/timeline_zh.yaml）');
      const choice = await ask('输入数字 (1/2/3): ');
      if (choice === '1') opts.type = 'explore';
      else if (choice === '2') opts.type = 'archive';
      else if (choice === '3') opts.type = 'timeline';
      else {
        console.error(paint('red', '无效选择，请重新运行并输入 1、2 或 3。'));
        process.exit(1);
      }
    }

    if (opts.type === 'timeline') {
      const yr = (await ask(`年份（默认 ${YEAR}）: `)) || YEAR;
      const ym = (await ask(`年月（例如 ${yr}.06，默认 ${YEAR}.${MONTH}）: `)) || `${YEAR}.${MONTH}`;
      const title = opts.title || (await ask('事件标题: '));
      const tag = (await ask('标签（如 工作/生活/学习/里程碑，默认 个人）: ')) || '个人';
      const summary = await ask('一句话简介: ');

      const snippet = [
        `    - date: "${escapeYaml(ym)}"`,
        `      title: "${escapeYaml(title)}"`,
        `      tag: "${escapeYaml(tag)}"`,
        `      summary: "${escapeYaml(summary)}"`,
        '      highlights:',
        '        - "关键要点 1"',
      ].join('\n');

      const file = join(ROOT, 'data', opts.lang === 'en' ? 'timeline_en.yaml' : 'timeline_zh.yaml');
      console.log('');
      console.log(paint('green', `请将下方片段粘贴到 ${file} 对应年份的 events: 下方：\n`));
      console.log(paint('yellow', snippet));
      return;
    }

    if (!opts.title) {
      opts.title = await ask('标题: ');
    }
    if (!opts.slug) {
      opts.slug = await ask('英文目录/文件名 slug（如 register-gmail，仅用小写字母/数字/短横线）: ');
    }
    const slug = sanitizeSlug(opts.slug);

    const defaultTags = opts.type === 'explore' ? '实用教程' : '思考';
    if (!opts.tags) {
      opts.tags = isOneLiner
        ? defaultTags
        : (await ask(`标签（多个用英文逗号分隔，默认：${defaultTags}）: `)) || defaultTags;
    }
    const tagList = opts.tags
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean);
    const tagLines = (tagList.length ? tagList : [defaultTags]).map((t) => `  - ${t}`).join('\n');

    if (opts.type === 'explore') {
      const dir = join(ROOT, 'content', opts.lang, 'explore', slug);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
      const target = join(dir, 'index.md');
      if (existsSync(target)) {
        console.error(paint('red', `[错误] 文件已存在：${target}`));
        process.exit(1);
      }

      const content = `---
title: "${escapeYaml(opts.title)}"
date: ${TODAY}
tags:
${tagLines}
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
`;
      writeFileSync(target, content, 'utf8');
      console.log('');
      console.log(paint('green', `已创建教程目录：${dir}`));
      console.log(paint('cyan', `正文文件：${target}`));
      console.log(
        paint('yellow', '提示：截图和几秒短视频（.png/.jpg/.mp4）直接拖进这个文件夹就能在文章里按文件名引用。')
      );
      return;
    }

    // archive / 沉淀
    if (!opts.sourceUrl && !isOneLiner) {
      opts.sourceUrl = await ask('原文链接（可选，原创或书单可直接回车跳过）: ');
    }
    if (!opts.author && !isOneLiner) {
      opts.author = await ask('作者（可选，直接回车跳过）: ');
    }
    if (!opts.source && !isOneLiner) {
      opts.source = await ask('来源/专栏名（可选，如 精读摘录）: ');
    }

    const dir = join(ROOT, 'content', opts.lang, 'blog');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const target = join(dir, `${slug}.md`);
    if (existsSync(target)) {
      console.error(paint('red', `[错误] 文件已存在：${target}`));
      process.exit(1);
    }

    const sourceUrlLine = opts.sourceUrl
      ? `sourceUrl: ${opts.sourceUrl}`
      : '# sourceUrl: https://example.com';

    const content = `---
title: "${escapeYaml(opts.title)}"
date: ${TODAY}
tags:
${tagLines}
author: "${escapeYaml(opts.author)}"
source: "${escapeYaml(opts.source)}"
${sourceUrlLine}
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
`;
    writeFileSync(target, content, 'utf8');
    console.log('');
    console.log(paint('green', `已创建沉淀文章：${target}`));
  } finally {
    if (rl) rl.close();
  }
}

main().catch((err) => {
  console.error(paint('red', err?.message || String(err)));
  process.exit(1);
});
