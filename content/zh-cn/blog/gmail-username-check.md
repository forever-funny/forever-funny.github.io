---
title: 海量邮箱注册查重：Gmail 式用户名可用性检查的技术实现与架构设计
date: 2026-12-26
tags:
  - 架构设计
  - 分布式系统
  - 系统设计
source: 架构推演笔记
featured: true
readTime: 12
description: 拆解数十亿账号规模下「边输入边校验、毫秒级反馈、提交零重复」背后的规范化、布隆过滤器、分层漏斗、Spanner 强一致事务与反枚举架构设计（含交互式演示与容量计算器）。
takeaways:
  - 检查路径追求「快」（规则 → 布隆过滤器 → 已占用缓存 → 陈旧读），提交路径追求「对」（强一致读写事务 + 主键唯一约束），读写分离是核心思想。
  - 规范化后的 canonical_key 是全系统唯一身份，贯穿布隆过滤器、缓存与数据库主键；利用「名字永不复用」的不对称性，已占用结果可永久缓存。
  - 30 亿用户名在 1% 误判率下仅需约 3.6 GB 布隆过滤器内存，既能微秒级直接放行未注册名称，也能零查库开销批量筛选推荐用户名。
---

在**数十亿**已有账号里，用户每敲一个字符就要在**几十毫秒**内告诉他「这个名字能不能用」，而且在最终提交时必须**绝对不能出现重复**。本文拆解这一看似简单的功能背后的数据结构、存储、一致性和工程取舍。

> **说明**：Google 未公开 Gmail 注册查重的内部实现。本文依据 Gmail 公开的用户名规则、Google 公开论文（Bigtable、Spanner、Bloom Filter 相关工作）以及业界通用实践做的**架构推演**，图中的流量比例、延迟等数字为**量级示意**，并非 Google 官方数据。

<style>
  .ff-guc-metrics {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
    margin: 1.15rem 0 1.25rem;
  }
  @media (min-width: 768px) {
    .ff-guc-metrics {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
  .ff-guc-metric {
    padding: 0.95rem 1rem;
    border-radius: var(--ff-radius-md);
    background: var(--glass-bg-subtle);
    border: 1px solid var(--glass-border-outer);
  }
  .ff-guc-metric-val {
    font-size: 1.45rem;
    font-weight: 760;
    line-height: 1.2;
    letter-spacing: -0.02em;
  }
  .ff-guc-metric-desc {
    margin-top: 0.35rem;
    font-size: 0.78rem;
    line-height: 1.55;
    color: var(--ff-text-secondary);
  }
  .ff-guc-cards-2 {
    display: grid;
    grid-template-columns: 1fr;
    gap: 0.85rem;
    margin: 1rem 0;
  }
  @media (min-width: 768px) {
    .ff-guc-cards-2 {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  .ff-guc-cards-4 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
    margin: 1rem 0;
  }
  @media (min-width: 768px) {
    .ff-guc-cards-4 {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
  .ff-guc-mini {
    padding: 0.9rem 1rem;
    border-radius: var(--ff-radius-md);
    background: var(--glass-bg-subtle);
    border: 1px solid var(--glass-border-outer);
    font-size: 0.85rem;
    line-height: 1.6;
  }
  .ff-guc-mini-title {
    font-weight: 680;
    color: var(--ff-text-primary);
    margin-bottom: 0.3rem;
  }
  .ff-guc-mini-body {
    color: var(--ff-text-secondary);
  }
  .ff-guc-svgwrap {
    width: 100%;
    overflow-x: auto;
    margin: 1.1rem 0 1.25rem;
    padding: 0.75rem;
    border-radius: var(--ff-radius-md);
    background: var(--glass-bg-subtle);
    border: 1px solid var(--glass-border-outer);
  }
  .ff-guc-svgwrap svg {
    width: 100%;
    min-width: 780px;
    height: auto;
    display: block;
  }
  .ff-guc-svgwrap--compact svg {
    min-width: 440px;
  }
  /* SVG theme-aware palette */
  .ff-guc-svg {
    --guc-card: #ffffff;
    --guc-border: rgba(30, 64, 124, 0.22);
    --guc-fg: #0f172a;
    --guc-muted: #52627a;
    --guc-c1: #0284c7;
    --guc-c2: #e11d48;
    --guc-c3: #d97706;
    --guc-c4: #15803d;
    --guc-c5: #7c3aed;
  }
  .dark .ff-guc-svg {
    --guc-card: #121a2d;
    --guc-border: rgba(196, 214, 255, 0.22);
    --guc-fg: #f1f5f9;
    --guc-muted: #9aa7bd;
    --guc-c1: #56c2ff;
    --guc-c2: #fb7185;
    --guc-c3: #fbbf24;
    --guc-c4: #4ade80;
    --guc-c5: #b69cff;
  }
  .ff-guc-svg .s-box { fill: var(--guc-card); stroke: var(--guc-border); stroke-width: 1.5; }
  .ff-guc-svg .s-b1 { fill: color-mix(in srgb, var(--guc-c1) 14%, var(--guc-card)); stroke: var(--guc-c1); stroke-width: 1.5; }
  .ff-guc-svg .s-b2 { fill: color-mix(in srgb, var(--guc-c2) 13%, var(--guc-card)); stroke: var(--guc-c2); stroke-width: 1.5; }
  .ff-guc-svg .s-b3 { fill: color-mix(in srgb, var(--guc-c3) 16%, var(--guc-card)); stroke: var(--guc-c3); stroke-width: 1.5; }
  .ff-guc-svg .s-b4 { fill: color-mix(in srgb, var(--guc-c4) 14%, var(--guc-card)); stroke: var(--guc-c4); stroke-width: 1.5; }
  .ff-guc-svg .s-b5 { fill: color-mix(in srgb, var(--guc-c5) 14%, var(--guc-card)); stroke: var(--guc-c5); stroke-width: 1.5; }
  .ff-guc-svg .s-t { fill: var(--guc-fg); font-size: 14px; }
  .ff-guc-svg .s-tb { fill: var(--guc-fg); font-size: 14px; font-weight: 700; }
  .ff-guc-svg .s-m { fill: var(--guc-muted); font-size: 12px; }
  .ff-guc-svg .mono { font-family: var(--ff-font-mono); }
  .ff-guc-svg .s-line { stroke: var(--guc-muted); stroke-width: 1.2; fill: none; }
  .ff-guc-svg .s-dash { stroke: var(--guc-muted); stroke-width: 1.2; stroke-dasharray: 4 4; fill: none; }
  .ff-guc-svg .a-r { stroke: var(--guc-c1); stroke-width: 2; fill: none; marker-end: url(#mB); }
  .ff-guc-svg .a-w { stroke: var(--guc-c2); stroke-width: 2; fill: none; marker-end: url(#mR); }
  .ff-guc-svg .a-g { stroke: var(--guc-muted); stroke-width: 1.6; fill: none; stroke-dasharray: 6 4; marker-end: url(#mG); }
  .ff-guc-svg .a-k { stroke: var(--guc-fg); stroke-width: 1.4; fill: none; marker-end: url(#mK); }
  .ff-guc-svg .a-kd { stroke: var(--guc-fg); stroke-width: 1.4; fill: none; stroke-dasharray: 5 4; marker-end: url(#mK); }
  .ff-guc-svg .mk-b { fill: var(--guc-c1); }
  .ff-guc-svg .mk-r { fill: var(--guc-c2); }
  .ff-guc-svg .mk-g { fill: var(--guc-muted); }
  .ff-guc-svg .mk-k { fill: var(--guc-fg); }
  .ff-guc-svg .f1 { fill: var(--guc-c1); }
  .ff-guc-svg .f2 { fill: var(--guc-c2); }
  .ff-guc-svg .f3 { fill: var(--guc-c3); }
  .ff-guc-svg .f4 { fill: var(--guc-c4); }
  .ff-guc-svg .f5 { fill: var(--guc-c5); }

  /* Interactive Widgets */
  .ff-guc-widget {
    margin: 1.15rem 0 1.35rem;
    padding: 1.1rem 1.2rem;
    border-radius: var(--ff-radius-md);
    background: var(--glass-bg-subtle);
    border: 1px solid var(--ff-accent-border);
    box-shadow: var(--glass-highlight-top);
  }
  .ff-guc-widget-title {
    font-size: 0.92rem;
    font-weight: 700;
    color: var(--ff-text-primary);
    margin-bottom: 0.7rem;
  }
  .ff-guc-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.75rem;
  }
  .ff-guc-input,
  .ff-guc-select {
    padding: 0.42rem 0.72rem;
    border-radius: 0.65rem;
    border: 1px solid var(--glass-border-outer);
    background: var(--glass-bg-elevated);
    color: var(--ff-text-primary);
    font-family: var(--ff-font-mono);
    font-size: 0.84rem;
    min-width: 0;
  }
  .dark .ff-guc-input,
  .dark .ff-guc-select {
    border-color: var(--glass-border);
  }
  .ff-guc-input:focus,
  .ff-guc-select:focus {
    outline: none;
    border-color: var(--ff-accent);
    box-shadow: 0 0 0 2px var(--ff-accent-soft);
  }
  .ff-guc-btn {
    padding: 0.42rem 0.85rem;
    border-radius: var(--ff-radius-pill);
    font-size: 0.8rem;
    font-weight: 600;
    border: 1px solid var(--glass-border-outer);
    background: var(--glass-bg-card);
    color: var(--ff-text-primary);
    cursor: pointer;
    transition: background-color 150ms ease, border-color 150ms ease, transform 150ms ease;
  }
  .ff-guc-btn:hover {
    border-color: var(--ff-accent-border);
    color: var(--ff-accent);
    transform: translateY(-1px);
  }
  .ff-guc-btn--pri {
    border-color: transparent;
    color: #ffffff;
    background: var(--ff-accent-gradient-btn);
    box-shadow: 0 5px 14px -5px var(--ff-accent-shadow);
  }
  .ff-guc-btn--pri:hover {
    color: #ffffff;
    background: var(--ff-accent-gradient-btn-hover);
  }
  .ff-guc-pill {
    display: inline-block;
    padding: 0.1rem 0.55rem;
    border-radius: var(--ff-radius-pill);
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--ff-accent);
    background: var(--ff-accent-soft);
    border: 1px solid var(--ff-accent-border);
    flex-shrink: 0;
  }
  .ff-guc-step {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    margin-bottom: 0.35rem;
    font-size: 0.84rem;
  }
  .ff-guc-box-ok {
    margin-top: 0.7rem;
    padding: 0.65rem 0.85rem;
    border-radius: 0.65rem;
    font-size: 0.86rem;
    background: rgba(34, 197, 94, 0.12);
    border: 1px solid rgba(34, 197, 94, 0.30);
  }
  .ff-guc-box-err {
    margin-top: 0.55rem;
    padding: 0.55rem 0.8rem;
    border-radius: 0.65rem;
    font-size: 0.82rem;
    background: rgba(244, 63, 94, 0.12);
    border: 1px solid rgba(244, 63, 94, 0.32);
  }
  .ff-guc-bloom-grid {
    display: grid;
    grid-template-columns: repeat(16, minmax(0, 1fr));
    gap: 0.3rem;
  }
  @media (max-width: 640px) {
    .ff-guc-bloom-grid {
      grid-template-columns: repeat(8, minmax(0, 1fr));
    }
  }
  .ff-guc-bit {
    aspect-ratio: 1 / 1;
    border-radius: 0.4rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--glass-border-outer);
    font-family: var(--ff-font-mono);
    background: var(--glass-bg-elevated);
    transition: transform 160ms ease, background-color 160ms ease;
  }
  .ff-guc-bit .ix {
    font-size: 0.65rem;
    color: var(--ff-text-tertiary);
    line-height: 1;
  }
  .ff-guc-bit .v {
    font-size: 0.8rem;
    font-weight: 700;
    line-height: 1.2;
  }
  .ff-guc-bit.on {
    background: var(--ff-sky-soft-strong);
    border-color: var(--ff-sky-border);
  }
  .ff-guc-bit.hit-add { outline: 2.5px solid #22c55e; }
  .ff-guc-bit.hit-q1 { outline: 2.5px solid #f59e0b; }
  .ff-guc-bit.hit-q0 { outline: 2.5px solid #ef4444; }
  .ff-guc-msg {
    margin-top: 0.75rem;
    padding: 0.65rem 0.85rem;
    border-radius: 0.65rem;
    font-size: 0.84rem;
    background: var(--glass-bg-card);
    border: 1px solid var(--glass-border-outer);
  }
  .ff-guc-stats {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem 1.35rem;
    margin-top: 0.55rem;
    font-family: var(--ff-font-mono);
    font-size: 0.76rem;
    color: var(--ff-text-tertiary);
  }
  .ff-guc-bars {
    margin-top: 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    font-size: 0.78rem;
  }
  .ff-guc-bar-row {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }
  .ff-guc-bar-label {
    width: 10rem;
    flex-shrink: 0;
    color: var(--ff-text-secondary);
  }
  .ff-guc-bar-track {
    flex: 1;
    min-width: 0;
    height: 12px;
    border-radius: 9999px;
    background: var(--glass-bg-card);
    overflow: hidden;
  }
  .ff-guc-bar-fill {
    height: 100%;
    border-radius: 9999px;
  }
  .ff-guc-bar-fill--sky { background: var(--ff-sky-gradient-btn); }
  .ff-guc-bar-fill--coral { background: var(--ff-coral-gradient-btn); }
  .ff-guc-bar-val {
    width: 5.5rem;
    text-align: right;
    flex-shrink: 0;
    font-family: var(--ff-font-mono);
    color: var(--ff-text-primary);
  }
</style>

## 1. 问题定义与核心挑战

<div class="ff-guc-metrics">
  <div class="ff-guc-metric">
    <div class="ff-guc-metric-val" style="color: var(--ff-sky);">18 亿+</div>
    <div class="ff-guc-metric-desc">Gmail 用户量（公开报道量级），加上已删除、保留名，集合规模按 <strong>30 亿</strong> 估算</div>
  </div>
  <div class="ff-guc-metric">
    <div class="ff-guc-metric-val" style="color: var(--ff-coral);">只增不减</div>
    <div class="ff-guc-metric-desc">Gmail 地址删除后<strong>不会再分配给任何人</strong>，名字空间单调增长</div>
  </div>
  <div class="ff-guc-metric">
    <div class="ff-guc-metric-val" style="color: #16a34a;">P99 &lt; 100ms</div>
    <div class="ff-guc-metric-desc">边输入边校验，需要即时反馈，且要承受注册高峰的读放大</div>
  </div>
  <div class="ff-guc-metric">
    <div class="ff-guc-metric-val" style="color: var(--ff-violet);">0 重复</div>
    <div class="ff-guc-metric-desc">两人同时抢注同一个名字，必须只有一人成功</div>
  </div>
</div>

本质上这是一个**超大规模集合的成员查询（Membership Query）**问题：给定字符串 `x`，判断 `x ∈ S`，其中 `|S| ≈ 3×10⁹`。难点不在于「能不能查」，而在于同时满足以下互相拉扯的需求：

| 需求 | 挑战 | 对应设计 |
| --- | --- | --- |
| 语义正确 | `Zhang.San`、`zhangsan`、`zhangsan+abc` 在 Gmail 里是同一个邮箱 | 先做**规范化**，所有查询与唯一约束都基于规范化后的 key |
| 低延迟高吞吐 | 输入即查，QPS 是注册量的几十倍；每次都打数据库成本高 | **分层过滤**：规则 → 布隆过滤器 → 缓存 → 存储 |
| 内存可控 | 30 亿字符串全量放内存需要数百 GB | **布隆过滤器**约 3.6 GB 即可（1% 误判率） |
| 绝对唯一 | 检查与提交之间存在时间窗口，存在并发竞争 | 「检查」只是**提示**，提交时用**强一致事务 + 主键唯一约束**兜底 |
| 全球可用 | 用户分布在全球，数据需多地域复制 | Spanner 式 **Paxos 多副本** + 就近**有界陈旧读** |
| 安全 | 可用性接口可被滥用来枚举邮箱 | 会话令牌、限流、风控、人机验证 |

> **一句话结论**：检查路径追求「快」，允许短暂陈旧和少量误判；提交路径追求「对」，用数据库主键唯一性作为唯一的真相来源（Single Source of Truth）。两条路径分离，是整个架构的核心思想。

## 2. 第一步：用户名规范化（Canonicalization）

查重之前必须先回答「什么叫同一个名字」。Gmail 的公开规则决定了查重的 key 不能是用户的原始输入：

| 规则 | 示例（都指向同一邮箱） | 规范化动作 |
| --- | --- | --- |
| 大小写不敏感 | `ZhangSan` ≡ `zhangsan` | 转小写 |
| 点号被忽略 | `zhang.san` ≡ `z.h.a.n.g.s.a.n` ≡ `zhangsan` | 移除所有 `.` |
| 加号别名 | `zhangsan+shop@gmail.com` 投递到 `zhangsan` | 截掉 `+` 及之后部分（注册时 `+` 本身不允许出现） |
| 域名等价 | `@googlemail.com` ≡ `@gmail.com` | 统一域名 |
| 字符与长度 | 仅允许 `a-z 0-9 .`，6–30 个字符，不能首尾是点、不能连续点 | 格式校验，前后端都做 |
| 保留 / 禁用 | `postmaster`、`abuse`、商标词、敏感词等 | 保留名单，视为「已占用」 |

规范化之后，`canonical_key` 是**全系统唯一**的身份：布隆过滤器里存它、缓存以它为 key、数据库主键也是它。用户的原始写法（如 `Zhang.San`）只作为展示名另存。

<div class="ff-guc-widget">
  <div class="ff-guc-widget-title">交互演示：用户名规范化过程</div>
  <div class="ff-guc-row">
    <input id="canonIn" class="ff-guc-input" style="flex: 1; min-width: 220px;" value="Zhang.San+Shopping@GoogleMail.com" aria-label="输入待规范化的邮箱用户名" />
  </div>
  <div id="canonOut"></div>
</div>

```go
// 规范化函数（Go 示意）
func Canonicalize(raw string) (string, error) {
    local := strings.ToLower(strings.TrimSpace(raw))
    if i := strings.LastIndex(local, "@"); i >= 0 {
        domain := local[i+1:]
        if domain != "gmail.com" && domain != "googlemail.com" {
            return "", ErrNotGmail
        }
        local = local[:i]
    }
    if i := strings.IndexByte(local, '+'); i >= 0 {
        local = local[:i] // 登录/投递时忽略 +tag
    }
    if err := validate(local); err != nil {
        return "", err // 字符集、长度、首尾点、连续点
    }
    return strings.ReplaceAll(local, ".", ""), nil // 去点 → canonical key
}
```

## 3. 整体架构

系统被拆成**两条路径**：蓝色的**检查路径（读）**服务「边输入边提示」，红色的**提交路径（写）**负责「最终落库且唯一」；灰色虚线是把新注册的名字异步同步给过滤器的**数据管道**。

<div class="ff-guc-svgwrap">
  <svg class="ff-guc-svg" viewBox="0 0 1000 530" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <marker id="mB" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="mk-b"/></marker>
      <marker id="mR" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="mk-r"/></marker>
      <marker id="mG" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="mk-g"/></marker>
      <marker id="mK" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="mk-k"/></marker>
    </defs>
    <rect x="15" y="65" width="140" height="95" rx="10" class="s-box"/>
    <text x="85" y="90" text-anchor="middle" class="s-tb">客户端</text>
    <text x="85" y="110" text-anchor="middle" class="s-m">Web / Android / iOS</text>
    <text x="85" y="128" text-anchor="middle" class="s-m">本地格式校验</text>
    <text x="85" y="146" text-anchor="middle" class="s-m">输入防抖 ~300ms</text>
    <rect x="185" y="65" width="150" height="95" rx="10" class="s-box"/>
    <text x="260" y="90" text-anchor="middle" class="s-tb">边缘接入 GFE</text>
    <text x="260" y="110" text-anchor="middle" class="s-m">TLS · 全球负载均衡</text>
    <text x="260" y="128" text-anchor="middle" class="s-m">限流 · 风控评分</text>
    <text x="260" y="146" text-anchor="middle" class="s-m">人机验证</text>
    <rect x="370" y="65" width="180" height="95" rx="10" class="s-box"/>
    <text x="460" y="90" text-anchor="middle" class="s-tb">注册编排服务</text>
    <text x="460" y="110" text-anchor="middle" class="s-m">Signup Orchestrator</text>
    <text x="460" y="128" text-anchor="middle" class="s-m">多步流程 · 会话令牌</text>
    <text x="460" y="146" text-anchor="middle" class="s-m">用户名推荐</text>
    <rect x="590" y="20" width="220" height="238" rx="12" class="s-b1"/>
    <text x="700" y="44" text-anchor="middle" class="s-tb">用户名可用性服务</text>
    <text x="700" y="62" text-anchor="middle" class="s-m">无状态 · 水平扩展 · 每区域部署</text>
    <rect x="605" y="74" width="190" height="42" rx="8" class="s-box"/>
    <text x="700" y="92" text-anchor="middle" class="s-t">L1 规则引擎</text>
    <text x="700" y="109" text-anchor="middle" class="s-m">格式 / 保留词 / 黑名单</text>
    <rect x="605" y="124" width="190" height="42" rx="8" class="s-box"/>
    <text x="700" y="142" text-anchor="middle" class="s-t">L2 布隆过滤器</text>
    <text x="700" y="159" text-anchor="middle" class="s-m">内存常驻 · ~3.6GB/副本</text>
    <rect x="605" y="174" width="190" height="42" rx="8" class="s-box"/>
    <text x="700" y="192" text-anchor="middle" class="s-t">L3 结果缓存</text>
    <text x="700" y="209" text-anchor="middle" class="s-m">「已占用」长期缓存</text>
    <text x="700" y="240" text-anchor="middle" class="s-m">「可能存在」且缓存未命中 → 查库</text>
    <rect x="850" y="40" width="135" height="190" rx="12" class="s-b4"/>
    <text x="917" y="66" text-anchor="middle" class="s-tb">Spanner</text>
    <text x="917" y="88" text-anchor="middle" class="s-m">UsernameIndex 表</text>
    <text x="917" y="106" text-anchor="middle" class="s-m">PK = canonical_key</text>
    <text x="917" y="130" text-anchor="middle" class="s-m">Paxos 多地域副本</text>
    <text x="917" y="148" text-anchor="middle" class="s-m">TrueTime 外部一致性</text>
    <text x="917" y="172" text-anchor="middle" class="s-m">权威数据源</text>
    <text x="917" y="190" text-anchor="middle" class="s-m">Single Source</text>
    <text x="917" y="206" text-anchor="middle" class="s-m">of Truth</text>
    <rect x="370" y="320" width="180" height="75" rx="10" class="s-b2"/>
    <text x="460" y="345" text-anchor="middle" class="s-tb">账号创建服务</text>
    <text x="460" y="365" text-anchor="middle" class="s-m">读写事务</text>
    <text x="460" y="383" text-anchor="middle" class="s-m">INSERT · 主键唯一约束</text>
    <rect x="590" y="320" width="220" height="150" rx="10" class="s-b3"/>
    <text x="700" y="348" text-anchor="middle" class="s-tb">过滤器更新器</text>
    <text x="700" y="372" text-anchor="middle" class="s-m">① 启动时加载全量快照</text>
    <text x="700" y="392" text-anchor="middle" class="s-m">② 从快照时间戳起重放变更</text>
    <text x="700" y="412" text-anchor="middle" class="s-m">③ 追平后才接流量</text>
    <text x="700" y="432" text-anchor="middle" class="s-m">④ 持续 add(新名字)</text>
    <rect x="850" y="300" width="135" height="62" rx="10" class="s-box"/>
    <text x="917" y="326" text-anchor="middle" class="s-tb">变更流</text>
    <text x="917" y="346" text-anchor="middle" class="s-m">Change Streams</text>
    <rect x="850" y="402" width="135" height="68" rx="10" class="s-box"/>
    <text x="917" y="428" text-anchor="middle" class="s-tb">离线全量构建</text>
    <text x="917" y="448" text-anchor="middle" class="s-m">Flume / MapReduce</text>
    <path d="M155 112 H183" class="a-k"/>
    <path d="M335 112 H368" class="a-k"/>
    <path d="M550 100 H588" class="a-r"/><text x="569" y="92" text-anchor="middle" class="s-m">check</text>
    <path d="M810 135 H848" class="a-r"/><text x="829" y="127" text-anchor="middle" class="s-m">读</text>
    <text x="830" y="152" text-anchor="middle" class="s-m">陈旧读</text>
    <path d="M460 160 V318" class="a-w"/><text x="468" y="245" class="s-m">submit</text>
    <path d="M550 357 H570 V284 H880 V232" class="a-w"/><text x="725" y="278" text-anchor="middle" class="s-m">强一致读写事务</text>
    <path d="M945 230 V298" class="a-g"/>
    <path d="M850 331 H812" class="a-g"/>
    <path d="M985 175 H996 V436 H987" class="a-g"/><text x="992" y="300" class="s-m" transform="rotate(90 992 300)">快照导出</text>
    <path d="M850 436 H812" class="a-g"/>
    <path d="M700 320 V260" class="a-g"/><text x="708" y="306" class="s-m">推送更新</text>
    <g transform="translate(20,500)">
      <path d="M0 0 H40" class="a-r"/><text x="48" y="5" class="s-m">检查路径（读，追求快）</text>
      <path d="M230 0 H270" class="a-w"/><text x="278" y="5" class="s-m">提交路径（写，追求对）</text>
      <path d="M460 0 H500" class="a-g"/><text x="508" y="5" class="s-m">异步数据管道（最终一致）</text>
    </g>
  </svg>
</div>

### 各组件职责

| 组件 | 职责 | 状态 |
| --- | --- | --- |
| 客户端 | 格式即时校验、防抖（避免每个键都发请求）、取消过期请求 | 无 |
| GFE / 边缘 | 就近接入、限流、风险评分、必要时人机验证 | 无 |
| 注册编排服务 | 维护多步注册流程、颁发会话令牌、调用可用性服务、生成推荐名 | 会话（短期） |
| 可用性服务 | 规范化 + L1/L2/L3 分层判断，必要时对 Spanner 做陈旧读 | 内存中的过滤器与缓存（可重建） |
| 账号创建服务 | 在一个读写事务中写入 `UsernameIndex` 与 `Accounts`，依赖主键唯一性保证不重复 | 无 |
| Spanner | 权威数据，全球强一致，按 key 范围自动分片 | 持久化 |
| 变更流 + 更新器 + 离线构建 | 保证每个区域的布隆过滤器「全量 + 增量」近实时包含所有已占用名字 | 派生数据 |

## 4. 分层过滤漏斗：让绝大多数请求不碰数据库

每一层都用更便宜的手段尽早给出答案，只有「确实无法判断」的请求才下沉到下一层（下图比例为示意）：

<div class="ff-guc-svgwrap">
  <svg class="ff-guc-svg" viewBox="0 0 1000 330" xmlns="http://www.w3.org/2000/svg">
    <rect x="100" y="15" width="500" height="46" rx="6" class="s-b5"/>
    <text x="350" y="44" text-anchor="middle" class="s-tb">全部检查请求 100%</text>
    <rect x="120" y="76" width="460" height="46" rx="6" class="s-b3"/>
    <text x="350" y="98" text-anchor="middle" class="s-tb">L1 规则引擎</text>
    <text x="350" y="115" text-anchor="middle" class="s-m">纯 CPU · 微秒级</text>
    <rect x="150" y="137" width="400" height="46" rx="6" class="s-b1"/>
    <text x="350" y="159" text-anchor="middle" class="s-tb">L2 布隆过滤器</text>
    <text x="350" y="176" text-anchor="middle" class="s-m">内存 · k 次位查找 · &lt;1µs</text>
    <rect x="200" y="198" width="300" height="46" rx="6" class="s-b4"/>
    <text x="350" y="220" text-anchor="middle" class="s-tb">L3 已占用缓存</text>
    <text x="350" y="237" text-anchor="middle" class="s-m">进程内 LRU + 分布式缓存</text>
    <rect x="270" y="259" width="160" height="46" rx="6" class="s-b2"/>
    <text x="350" y="281" text-anchor="middle" class="s-tb">Spanner</text>
    <text x="350" y="298" text-anchor="middle" class="s-m">陈旧读 · 毫秒级</text>
    <path d="M582 99 H640" class="a-k"/><text x="648" y="96" class="s-t">拦截 ~8%：格式非法 / 保留词</text><text x="648" y="114" class="s-m">→ 直接返回「不可用 + 原因」</text>
    <path d="M552 160 H640" class="a-k"/><text x="648" y="157" class="s-t">~35%：某一位为 0 ⇒ <tspan font-weight="700">一定未注册</tspan></text><text x="648" y="175" class="s-m">→ 直接返回「可用」（布隆过滤器无假阴性）</text>
    <path d="M502 221 H640" class="a-k"/><text x="648" y="218" class="s-t">~45%：命中「已占用」缓存</text><text x="648" y="236" class="s-m">→ 返回「已占用」（名字不复用，缓存永不过期也安全）</text>
    <path d="M432 282 H640" class="a-k"/><text x="648" y="279" class="s-t">~12% 才真正查库</text><text x="648" y="297" class="s-m">→ 其中极少数是布隆假阳性，查完结果仍正确</text>
    <text x="20" y="44" class="s-m">入口</text>
    <text x="20" y="282" class="s-m">兜底</text>
  </svg>
</div>

```go
// 可用性服务核心逻辑（Go 伪代码）
func (s *Svc) Check(ctx context.Context, raw string) Result {
    key, err := Canonicalize(raw)
    if err != nil               { return Invalid(err) }          // L0 格式
    if s.rules.Reserved(key)    { return Taken }                 // L1 保留词/黑名单
    if !s.bloom.MayContain(key) { return Available }             // L2 一定不存在 → 快速返回
    if s.takenCache.Has(key)    { return Taken }                 // L3 已占用缓存

    row, err := s.db.Single().WithTimestampBound(spanner.MaxStaleness(10 * time.Second)).
        ReadRow(ctx, "UsernameIndex", spanner.Key{key}, []string{"Status", "ExpireAt"})
    if spanner.ErrCode(err) == codes.NotFound {
        return Available // 布隆假阳性
    }
    if row.IsActiveOrTombstone() {
        s.takenCache.Add(key) // 永久占用才缓存
    }
    return Taken // 含他人临时预留
}
```

## 5. 布隆过滤器：用 3.6 GB 表示 30 亿个名字

### 5.1 原理

布隆过滤器（Bloom Filter, 1970）是一个长度为 `m` 的位数组加 `k` 个独立哈希函数：

- **插入** `x`：计算 `h₁(x)…h_k(x) mod m`，把这 `k` 个位置置 1。
- **查询** `x`：检查这 `k` 个位置，**只要有一位是 0，`x` 一定不在集合中**；全部为 1 时，`x` **可能**在集合中。
- **无假阴性、有假阳性**：已插入的元素永远查得到；未插入的元素可能因为其它元素「碰巧」把位全置 1 而被误判。
- 工程上常用**双重哈希**（Kirsch–Mitzenmacher）：只算两个哈希 `h₁, h₂`，用 `gᵢ = h₁ + i·h₂` 模拟 `k` 个哈希，性能几乎无损。

> **为什么正好适合这个场景**：布隆过滤器的错误是**单向**的。「位为 0 ⇒ 可用」这一结论 100% 可靠，可以直接返回；「可能存在」的少量误判只会多一次查库，不会给出错误答案。再加上 Gmail 名字**永不删除**，标准布隆过滤器不支持删除的缺点在这里恰好不是问题。

<div class="ff-guc-widget">
  <div class="ff-guc-widget-title">交互演示：m = 64 位，k = 3 个哈希（输入会先做规范化）</div>
  <div class="ff-guc-row">
    <input id="bfIn" class="ff-guc-input" style="flex: 1; min-width: 160px;" value="zhang.san" aria-label="输入测试用户名" />
    <button type="button" class="ff-guc-btn ff-guc-btn--pri" id="bfAdd">注册（插入）</button>
    <button type="button" class="ff-guc-btn" id="bfQuery">检查（查询）</button>
    <button type="button" class="ff-guc-btn" id="bfRand">随机注册 15 个</button>
    <button type="button" class="ff-guc-btn" id="bfReset">重置</button>
  </div>
  <div id="bfGrid" class="ff-guc-bloom-grid"></div>
  <div id="bfMsg" class="ff-guc-msg"></div>
  <div class="ff-guc-stats">
    <span>已插入 n = <b id="bfN">0</b></span>
    <span>置位比例 = <b id="bfFill">0%</b></span>
    <span>理论误判率 (1−e^(−kn/m))^k = <b id="bfFpr">0%</b></span>
  </div>
  <p style="margin: 0.5rem 0 0; font-size: 0.78rem; color: var(--ff-text-tertiary);">提示：点「随机注册 15 个」让位数组变满，再查询没注册过的名字（如 <code>qwerty123</code>、<code>helloworld</code>），观察假阳性概率如何上升。</p>
</div>

### 5.2 容量计算

给定元素数 `n` 与目标误判率 `p`，最优参数为：

- 位数组大小：`m = − n · ln(p) / (ln 2)²`
- 最优哈希数：`k = (m / n) · ln 2`
- 近似误判率：`p ≈ (1 − e^(−kn/m))^k`

<div class="ff-guc-widget">
  <div class="ff-guc-widget-title">交互演示：布隆过滤器容量与内存计算器</div>
  <div class="ff-guc-row" style="gap: 0.85rem;">
    <label style="display: inline-flex; align-items: center; gap: 0.45rem; font-size: 0.84rem;">
      <span>元素数 n（亿）</span>
      <input id="cN" type="number" class="ff-guc-input" style="width: 5.5rem;" value="30" min="0.01" step="1" />
    </label>
    <label style="display: inline-flex; align-items: center; gap: 0.45rem; font-size: 0.84rem;">
      <span>目标误判率 p</span>
      <select id="cP" class="ff-guc-select">
        <option value="0.01" selected>1%</option>
        <option value="0.001">0.1%</option>
        <option value="0.0001">0.01%</option>
        <option value="0.00001">0.001%</option>
      </select>
    </label>
  </div>
  <div id="cOut" class="ff-guc-cards-4" style="margin: 0.5rem 0 0;"></div>
  <div id="cBars" class="ff-guc-bars"></div>
</div>

### 5.3 工程化要点

| 问题 | 做法 |
| --- | --- |
| 单个过滤器 3.6 GB，加载慢、更新锁粒度大 | 按 `hash(key) mod 64` **分片**成 64 个子过滤器，每片约 56 MB，可并行加载、单独替换 |
| CPU 缓存不友好（k 次随机内存访问） | 使用**分块布隆过滤器（Blocked Bloom）**：先哈希到一个 64 字节缓存行，再在行内置 k 位，一次查询只触发 1 次 cache miss |
| 哈希函数选择 | 非加密的高速哈希（xxHash / Murmur3 / CityHash），一次 128 位输出拆成 `h₁, h₂` |
| 并发读写 | 位只会从 0 变 1，单调写入，用原子 `OR` 即可，读无需加锁 |
| 多区域 | 每个区域的每个可用性服务实例都持有完整副本（或按分片路由），无跨区域依赖 |
| 如果将来需要删除 | 换成计数布隆过滤器（约 4 倍内存）或**布谷鸟过滤器 Cuckoo Filter**（支持删除且低误判率下更省空间） |

```go
// 分块布隆过滤器（Go 示意）：一次查询只访问一个 512-bit 块
type BlockedBloom struct {
    blocks [][8]uint64
    k      int
}

func (b *BlockedBloom) idx(key string) (blk uint64, h1, h2 uint32) {
    h := xxh3.HashString128(key)
    return h.Hi % uint64(len(b.blocks)), uint32(h.Lo), uint32(h.Lo>>32) | 1
}

func (b *BlockedBloom) Add(key string) {
    blk, h1, h2 := b.idx(key)
    for i := 0; i < b.k; i++ {
        bit := (h1 + uint32(i)*h2) % 512
        atomic.OrUint64(&b.blocks[blk][bit/64], 1<<(bit%64)) // 只置 1，无需锁
    }
}

func (b *BlockedBloom) MayContain(key string) bool {
    blk, h1, h2 := b.idx(key)
    for i := 0; i < b.k; i++ {
        bit := (h1 + uint32(i)*h2) % 512
        if atomic.LoadUint64(&b.blocks[blk][bit/64])&(1<<(bit%64)) == 0 {
            return false
        }
    }
    return true
}
```

## 6. 权威存储层：Spanner / Bigtable 上的点查

### 6.1 表结构

```sql
CREATE TABLE UsernameIndex (
  CanonicalKey  STRING(64)  NOT NULL,   -- 规范化后的用户名，如 zhangsan2026
  AccountId     INT64,                  -- 绑定的账号；RESERVED 时为空
  Status        STRING(16)  NOT NULL,   -- ACTIVE | DELETED(墓碑，永不复用) | RESERVED | BLOCKED
  DisplayName   STRING(64),             -- 用户原始写法，如 Zhang.San.2026
  SessionId     STRING(64),             -- 临时预留的会话
  ExpireAt      TIMESTAMP,              -- 仅 RESERVED 有值
  CreatedAt     TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
) PRIMARY KEY (CanonicalKey),
  ROW DELETION POLICY (OLDER_THAN(ExpireAt, INTERVAL 1 DAY)); -- 过期预留自动清理；ExpireAt 为 NULL 的行不受影响

CREATE TABLE Accounts (
  AccountId    INT64      NOT NULL,
  CanonicalKey STRING(64) NOT NULL
) PRIMARY KEY (AccountId);
```

关键点：**唯一性由主键本身保证**，不需要额外的唯一索引；查重就是一次**主键点查**。账号删除时把 `Status` 改成 `DELETED` 而不是删行——这一行「墓碑」就是「删除后不可复用」规则的物理实现。

### 6.2 分片与复制

<div class="ff-guc-svgwrap">
  <svg class="ff-guc-svg" viewBox="0 0 1000 285" xmlns="http://www.w3.org/2000/svg">
    <text x="20" y="30" class="s-tb">按主键范围自动切分（Split）</text>
    <g>
      <rect x="20" y="45" width="180" height="40" class="s-b1"/><text x="110" y="70" text-anchor="middle" class="s-t mono">[ "" , "chen" )</text>
      <rect x="200" y="45" width="180" height="40" class="s-b4"/><text x="290" y="70" text-anchor="middle" class="s-t mono">[ "chen" , "li" )</text>
      <rect x="380" y="45" width="180" height="40" class="s-b3"/><text x="470" y="70" text-anchor="middle" class="s-t mono">[ "li" , "wang" )</text>
      <rect x="560" y="45" width="180" height="40" class="s-b5"/><text x="650" y="70" text-anchor="middle" class="s-t mono">[ "wang" , "zh" )</text>
      <rect x="740" y="45" width="240" height="40" class="s-b2"/><text x="860" y="70" text-anchor="middle" class="s-t mono">[ "zh" , ∞ ) ← 热点再切分</text>
    </g>
    <path d="M290 85 L170 135" class="s-dash"/><path d="M290 85 L830 135" class="s-dash"/>
    <rect x="60" y="135" width="880" height="135" rx="12" class="s-box"/>
    <text x="80" y="160" class="s-tb">Split [ "chen" , "li" ) 对应的 Paxos 组</text>
    <rect x="90" y="180" width="180" height="70" rx="10" class="s-b4"/><text x="180" y="205" text-anchor="middle" class="s-tb">★ Leader</text><text x="180" y="225" text-anchor="middle" class="s-m">us-central1</text><text x="180" y="242" text-anchor="middle" class="s-m">处理读写事务、持锁</text>
    <rect x="320" y="180" width="160" height="70" rx="10" class="s-box"/><text x="400" y="205" text-anchor="middle" class="s-t">读写副本</text><text x="400" y="225" text-anchor="middle" class="s-m">us-east1</text>
    <rect x="530" y="180" width="160" height="70" rx="10" class="s-box"/><text x="610" y="205" text-anchor="middle" class="s-t">读写副本</text><text x="610" y="225" text-anchor="middle" class="s-m">europe-west1</text>
    <rect x="740" y="180" width="170" height="70" rx="10" class="s-box"/><text x="825" y="205" text-anchor="middle" class="s-t">只读副本</text><text x="825" y="225" text-anchor="middle" class="s-m">asia-east1</text><text x="825" y="242" text-anchor="middle" class="s-m">服务就近陈旧读</text>
    <path d="M270 215 H318" class="a-k"/><path d="M480 215 H528" class="a-k"/><path d="M690 215 H738" class="a-g"/>
    <text x="400" y="264" text-anchor="middle" class="s-m">多数派确认后提交</text>
  </svg>
</div>

- **范围分片**：Spanner / Bigtable 按主键字典序切成 Split / Tablet，按数据量和负载自动分裂、迁移。中文拼音姓氏前缀（`zhang`、`wang`、`li`）天然更热，系统会把它们切得更细。
- **可选的哈希前缀**：若担心字典序热点，可把主键改成 `(ShardId = hash(key) % 1024, CanonicalKey)`。查重只需点查、不需范围扫描，代价几乎为零。
- **Paxos 复制**：每个 Split 是一个 Paxos 组，写入需多数派确认；读可以走 Leader（强读）或任意副本（陈旧读）。
- **TrueTime**：Spanner 用带误差界的全局时钟给事务分配提交时间戳，提供**外部一致性**——A 先提交成功，之后任何地方开始的读都一定能看到 A。

### 6.3 单次点查在 LSM 存储引擎里发生了什么

Bigtable（以及 Spanner 早期的 Tablet 存储）基于 LSM-Tree。有意思的是，**布隆过滤器在存储引擎内部又被用了一次**：每个 SSTable 文件附带自己的布隆过滤器，查询时可以跳过绝大多数不包含该 key 的文件，避免无谓的磁盘 IO。

<div class="ff-guc-svgwrap">
  <svg class="ff-guc-svg" viewBox="0 0 1000 250" xmlns="http://www.w3.org/2000/svg">
    <rect x="10" y="90" width="120" height="56" rx="8" class="s-b5"/><text x="70" y="114" text-anchor="middle" class="s-tb">Get(key)</text><text x="70" y="134" text-anchor="middle" class="s-m mono">zhangsan2026</text>
    <rect x="160" y="90" width="120" height="56" rx="8" class="s-b1"/><text x="220" y="114" text-anchor="middle" class="s-tb">MemTable</text><text x="220" y="134" text-anchor="middle" class="s-m">内存 · 最新写</text>
    <rect x="310" y="90" width="120" height="56" rx="8" class="s-b1"/><text x="370" y="114" text-anchor="middle" class="s-tb">Block Cache</text><text x="370" y="134" text-anchor="middle" class="s-m">热数据块</text>
    <path d="M130 118 H158" class="a-k"/><path d="M280 118 H308" class="a-k"/>
    <text x="220" y="80" text-anchor="middle" class="s-m">未命中</text><text x="370" y="80" text-anchor="middle" class="s-m">未命中</text>
    <g>
      <rect x="480" y="20" width="230" height="52" rx="8" class="s-box"/><text x="500" y="42" class="s-t">SSTable #1</text>
      <rect x="600" y="30" width="100" height="32" rx="6" class="s-b2"/><text x="650" y="51" text-anchor="middle" class="s-m">Bloom ✗ 跳过</text>
      <rect x="480" y="92" width="230" height="52" rx="8" class="s-box"/><text x="500" y="114" class="s-t">SSTable #2</text>
      <rect x="600" y="102" width="100" height="32" rx="6" class="s-b2"/><text x="650" y="123" text-anchor="middle" class="s-m">Bloom ✗ 跳过</text>
      <rect x="480" y="164" width="230" height="52" rx="8" class="s-box"/><text x="500" y="186" class="s-t">SSTable #3</text>
      <rect x="600" y="174" width="100" height="32" rx="6" class="s-b4"/><text x="650" y="195" text-anchor="middle" class="s-m">Bloom ✓ 可能有</text>
    </g>
    <path d="M430 118 H455 V46 H478" class="a-k"/><path d="M455 118 H478" class="a-k"/><path d="M455 118 V190 H478" class="a-k"/>
    <rect x="750" y="164" width="100" height="52" rx="8" class="s-b3"/><text x="800" y="186" text-anchor="middle" class="s-t">索引块</text><text x="800" y="204" text-anchor="middle" class="s-m">二分定位</text>
    <rect x="880" y="164" width="110" height="52" rx="8" class="s-b4"/><text x="935" y="186" text-anchor="middle" class="s-t">数据块</text><text x="935" y="204" text-anchor="middle" class="s-m">≈1 次磁盘 IO</text>
    <path d="M710 190 H748" class="a-k"/><path d="M850 190 H878" class="a-k"/>
    <text x="500" y="240" class="s-m">每个 SSTable 自带 ~10 bit/key 的布隆过滤器常驻内存：N 个文件中通常只需真正读 1 个</text>
  </svg>
</div>

## 7. 一致性与并发：「检查」是提示，「提交」是权威

检查与提交之间隔着用户填写密码、手机号验证等步骤，可能长达数分钟。这期间名字随时可能被别人抢走，所以**检查结果永远只是建议**，真正的唯一性只能在提交时由数据库保证。这也让检查路径可以放心使用陈旧读和最终一致的布隆过滤器。

### 7.1 完整注册时序

<div class="ff-guc-svgwrap">
  <svg class="ff-guc-svg" viewBox="0 0 1000 600" xmlns="http://www.w3.org/2000/svg">
    <g>
      <rect x="30" y="15" width="100" height="40" rx="8" class="s-b5"/><text x="80" y="40" text-anchor="middle" class="s-tb">用户</text>
      <rect x="200" y="15" width="120" height="40" rx="8" class="s-box"/><text x="260" y="40" text-anchor="middle" class="s-tb">前端</text>
      <rect x="390" y="15" width="140" height="40" rx="8" class="s-b1"/><text x="460" y="40" text-anchor="middle" class="s-tb">可用性服务</text>
      <rect x="600" y="15" width="130" height="40" rx="8" class="s-b2"/><text x="665" y="40" text-anchor="middle" class="s-tb">注册/创建服务</text>
      <rect x="820" y="15" width="120" height="40" rx="8" class="s-b4"/><text x="880" y="40" text-anchor="middle" class="s-tb">Spanner</text>
    </g>
    <path d="M80 55 V585" class="s-dash"/><path d="M260 55 V585" class="s-dash"/><path d="M460 55 V585" class="s-dash"/><path d="M665 55 V585" class="s-dash"/><path d="M880 55 V585" class="s-dash"/>
    <rect x="15" y="64" width="970" height="200" rx="8" fill="none" class="s-dash"/>
    <text x="22" y="80" class="s-m">阶段一：检查（可多次，读路径）</text>
    <path d="M80 98 H258" class="a-k"/><text x="170" y="92" text-anchor="middle" class="s-m">输入 Zhang.San.2026</text>
    <rect x="268" y="106" width="170" height="26" rx="5" class="s-box"/><text x="353" y="124" text-anchor="middle" class="s-m">防抖 300ms + 格式校验</text>
    <path d="M260 152 H458" class="a-r"/><text x="360" y="146" text-anchor="middle" class="s-m">GET /check?u=…</text>
    <rect x="470" y="160" width="300" height="44" rx="5" class="s-box"/>
    <text x="480" y="178" class="s-m">规范化 → zhangsan2026；L1 通过</text>
    <text x="480" y="196" class="s-m">Bloom：第 37 位为 0 ⇒ 一定未注册</text>
    <path d="M460 222 H262" class="a-kd"/><text x="360" y="216" text-anchor="middle" class="s-m">{ available: true }</text>
    <path d="M260 250 H82" class="a-kd"/><text x="170" y="244" text-anchor="middle" class="s-m">✓ 此用户名可用</text>
    <rect x="15" y="274" width="970" height="250" rx="8" fill="none" class="s-dash"/>
    <text x="22" y="290" class="s-m">阶段二：提交（一次，写路径）</text>
    <path d="M80 308 H258" class="a-k"/><text x="170" y="302" text-anchor="middle" class="s-m">填写密码/手机，提交</text>
    <path d="M260 336 H663" class="a-w"/><text x="460" y="330" text-anchor="middle" class="s-m">POST /accounts</text>
    <path d="M665 364 H878" class="a-w"/><text x="770" y="358" text-anchor="middle" class="s-m">BEGIN RW; Read(key) 加锁</text>
    <path d="M880 390 H667" class="a-kd"/><text x="770" y="384" text-anchor="middle" class="s-m">NotFound</text>
    <path d="M665 418 H878" class="a-w"/><text x="770" y="412" text-anchor="middle" class="s-m">Insert Index + Account; COMMIT</text>
    <rect x="770" y="426" width="210" height="44" rx="5" class="s-box"/>
    <text x="780" y="444" class="s-m">Paxos 多数派写入</text><text x="780" y="461" class="s-m">TrueTime commit-wait</text>
    <path d="M880 488 H667" class="a-kd"/><text x="770" y="482" text-anchor="middle" class="s-m">OK / ALREADY_EXISTS</text>
    <path d="M665 510 H262" class="a-kd"/><text x="460" y="504" text-anchor="middle" class="s-m">201 创建成功 / 409 已被占用 + 推荐名</text>
    <path d="M880 560 H462" class="a-g"/><text x="670" y="553" text-anchor="middle" class="s-m">异步：变更流 → bloom.Add(zhangsan2026)，通常秒级</text>
  </svg>
</div>

### 7.2 并发抢注：两人同时提交同一个名字

<div class="ff-guc-svgwrap">
  <svg class="ff-guc-svg" viewBox="0 0 1000 330" xmlns="http://www.w3.org/2000/svg">
    <text x="20" y="75" class="s-tb">用户 A</text><text x="20" y="155" class="s-tb">用户 B</text><text x="20" y="255" class="s-tb">Spanner</text>
    <text x="20" y="273" class="s-m">key 所在 Leader</text>
    <path d="M110 70 H970" class="s-dash"/><path d="M110 150 H970" class="s-dash"/><path d="M110 250 H970" class="s-line"/>
    <circle cx="170" cy="70" r="6" class="f1"/><text x="170" y="52" text-anchor="middle" class="s-m">check ✓ 可用</text>
    <circle cx="230" cy="150" r="6" class="f1"/><text x="230" y="132" text-anchor="middle" class="s-m">check ✓ 可用</text>
    <path d="M380 70 V244" class="a-w"/><text x="388" y="96" class="s-m">A 提交：读 key，加锁</text>
    <path d="M430 150 V244" class="a-w"/><text x="438" y="176" class="s-m">B 提交：读同一 key</text>
    <rect x="380" y="232" width="200" height="36" rx="6" class="s-b4"/><text x="480" y="255" text-anchor="middle" class="s-m">A 持锁 · B 等待/被中止重试</text>
    <circle cx="600" cy="250" r="7" class="f4"/><text x="600" y="292" text-anchor="middle" class="s-m">A COMMIT ts=T₁</text>
    <path d="M600 244 V78" class="a-kd"/><text x="608" y="110" class="s-m">A：注册成功 ✓</text>
    <circle cx="720" cy="250" r="7" class="f2"/><text x="720" y="310" text-anchor="middle" class="s-m">B 重读：行已存在 → ALREADY_EXISTS</text>
    <path d="M720 244 V158" class="a-kd"/><text x="728" y="190" class="s-m">B：409 + 推荐 zhangsan2027…</text>
    <text x="980" y="245" text-anchor="end" class="s-m">时间 →</text>
  </svg>
</div>

Spanner 读写事务使用**两阶段锁 + wound-wait** 死锁预防：同一行上的冲突事务被串行化，后到者要么等待、要么被中止后自动重试，重试时就会读到 A 已提交的行。最终结果**可串行化**，不可能两人都成功。

```go
// 提交路径：在一个读写事务内完成「查 + 写」（Go 示意）
_, err := client.ReadWriteTransaction(ctx, func(ctx context.Context, txn *spanner.ReadWriteTransaction) error {
    row, err := txn.ReadRow(ctx, "UsernameIndex", spanner.Key{key}, []string{"Status", "SessionId", "ExpireAt"})
    switch {
    case spanner.ErrCode(err) == codes.NotFound:
        // 无人占用，继续
    case err != nil:
        return err
    case isMyReservation(row, sessionID) || isExpiredReservation(row, now):
        // 自己的预留或已过期的他人预留（TTL 清理是异步的），可以覆盖
    default:
        return ErrUsernameTaken // ACTIVE / DELETED 墓碑 / 他人有效预留
    }
    return txn.BufferWrite([]*spanner.Mutation{
        spanner.InsertOrUpdateMap("UsernameIndex", map[string]any{
            "CanonicalKey": key, "AccountId": accID, "Status": "ACTIVE", "DisplayName": raw,
            "ExpireAt": nil, "CreatedAt": spanner.CommitTimestamp,
        }),
        spanner.InsertMap("Accounts", map[string]any{
            "AccountId": accID, "CanonicalKey": key,
        }),
    }) // 两张表在同一事务内原子提交
})
```

### 7.3 可选：流程中的软预留

为了避免「用户花 3 分钟填完资料才发现名字被抢」，可以在用户点「下一步」时写入一行 `Status=RESERVED, ExpireAt=now+15min` 的预留记录（同样走读写事务）。预留期间其他人检查到的是「已占用」，过期后由 TTL 策略清理，或在提交事务里判定为可覆盖。这本质上是一个**带租约的分布式锁**，代价是需要配合限流，防止攻击者批量预留热门名字。

## 8. 缓存策略：利用「名字永不复用」的不对称性

<div class="ff-guc-cards-2">
  <div class="ff-guc-mini">
    <div class="ff-guc-mini-title">「已占用」结果 → 可以长期缓存</div>
    <div class="ff-guc-mini-body"><code>ACTIVE</code> 和 <code>DELETED</code> 墓碑状态都是<strong>终态</strong>：一旦被占用就永远被占用，缓存永远不会「过期失效」，不存在缓存一致性问题。热门名字（<code>john</code>、<code>zhangwei</code>）会被反复检查，命中率极高。</div>
  </div>
  <div class="ff-guc-mini">
    <div class="ff-guc-mini-title">「可用」结果 → 不缓存或极短 TTL</div>
    <div class="ff-guc-mini-body">「可用」随时可能变成「已占用」。好在这类请求通常已被布隆过滤器以微秒级直接回答，本来就不需要缓存。</div>
  </div>
</div>

> **避坑提醒**：`RESERVED` 预留状态不是终态，不能进入长期缓存，最多短 TTL（如 30 秒）。把临时状态当终态缓存，会导致预留过期后名字长时间显示「已占用」。

缓存层级：**进程内 LRU**（最热的百万级 key，零网络开销）→ **区域级分布式缓存**（Memcache 类）→ Spanner。由于布隆过滤器已承担了「否定」查询，缓存只需负责「肯定」查询，两者正好互补。

## 9. 过滤器的构建与增量同步：全量快照 + 变更重放

布隆过滤器是从 Spanner 派生出来的数据，必须保证它「至少包含所有已提交的名字」。典型的 Lambda 式做法：

<div class="ff-guc-svgwrap">
  <svg class="ff-guc-svg" viewBox="0 0 1000 250" xmlns="http://www.w3.org/2000/svg">
    <path d="M40 150 H960" class="a-k"/>
    <text x="960" y="175" text-anchor="end" class="s-m">时间 →</text>
    <circle cx="100" cy="150" r="7" class="f5"/><text x="100" y="180" text-anchor="middle" class="s-tb">T₀</text><text x="100" y="198" text-anchor="middle" class="s-m">快照时间戳</text>
    <circle cx="400" cy="150" r="7" class="f3"/><text x="400" y="180" text-anchor="middle" class="s-tb">T₁</text><text x="400" y="198" text-anchor="middle" class="s-m">构建完成并分发</text>
    <circle cx="600" cy="150" r="7" class="f4"/><text x="600" y="180" text-anchor="middle" class="s-tb">T₂</text><text x="600" y="198" text-anchor="middle" class="s-m">追平变更流</text>
    <rect x="100" y="40" width="300" height="34" rx="6" class="s-b5"/><text x="250" y="62" text-anchor="middle" class="s-t">离线构建：在 T₀ 一致性快照上全表扫描</text>
    <rect x="400" y="84" width="200" height="34" rx="6" class="s-b3"/><text x="500" y="106" text-anchor="middle" class="s-t">重放 T₀ 之后的变更</text>
    <rect x="600" y="84" width="360" height="34" rx="6" class="s-b4"/><text x="780" y="106" text-anchor="middle" class="s-t">实时订阅：新注册秒级 add()，开始接流量</text>
    <path d="M100 74 V143" class="s-dash"/><path d="M400 118 V143" class="s-dash"/><path d="M600 118 V143" class="s-dash"/>
    <text x="40" y="232" class="s-m">关键：从 T₀（而非 T₁）开始重放。布隆插入是幂等的，重复插入无害；只要不漏掉任何一条，过滤器就不会产生假阴性。</text>
  </svg>
</div>

- **一致性快照**：Spanner 支持在指定时间戳做快照读，全表扫描不阻塞在线写入。
- **就绪探针**：实例追平变更流之前标记为 NotReady，不接检查流量，避免用不完整的过滤器服务请求。
- **传播延迟窗口**：刚注册的名字在秒级内可能还没进入某个区域的过滤器，此时检查会误报「可用」——但提交时会被事务拒绝，所以**不影响正确性**，只影响极少数用户体验。
- **定期重建**：每天/每周用新快照重建一次，顺便调整 `m` 以适应增长，使误判率保持在目标值附近。
- **数据完整性校验**：构建后用随机抽样的已注册名字验证「全部命中」，防止构建作业的 bug 导致假阴性。

## 10. 用户名推荐：布隆过滤器的批量收益

名字被占用时，Gmail 会给出几个可用的候选。生成一批候选再逐个查库很贵，而布隆过滤器让这件事几乎免费：

<div class="ff-guc-cards-4">
  <div class="ff-guc-mini">
    <div class="ff-guc-mini-title">① 生成候选</div>
    <div class="ff-guc-mini-body">姓名组合 + 生日/数字后缀 + 点号变体，一次生成 50–100 个</div>
  </div>
  <div class="ff-guc-mini">
    <div class="ff-guc-mini-title">② 规范化去重</div>
    <div class="ff-guc-mini-body"><code>zhang.san2026</code> 与 <code>zhangsan2026</code> 合并为一个 key</div>
  </div>
  <div class="ff-guc-mini">
    <div class="ff-guc-mini-title">③ 布隆批量筛</div>
    <div class="ff-guc-mini-body">保留「一定不存在」的候选，几十微秒完成，无需查库</div>
  </div>
  <div class="ff-guc-mini">
    <div class="ff-guc-mini-title">④ 排序返回</div>
    <div class="ff-guc-mini-body">按可读性/与姓名相似度排序，返回前 3 个</div>
  </div>
</div>

只返回布隆过滤器判定为「一定不存在」的候选，保证推荐出去的名字在那一刻确实可用（传播窗口除外），用户点选后仍走正常的提交事务。

## 11. 安全与反枚举

用户名可用性接口天然会泄露「某个地址是否存在」，可被用来批量验证邮箱名单（垃圾邮件、撞库前期侦察）。常见的防护层次：

| 手段 | 说明 |
| --- | --- |
| 流程绑定的会话令牌 | 只有完成注册前置步骤（姓名、生日等）的会话才能调用检查接口，裸调 API 无效 |
| 多维限流 | 按 IP / 设备指纹 / 会话 / ASN 做令牌桶限流；单会话检查次数设上限 |
| 风险评分 | 结合请求节奏、设备环境、IP 信誉等信号判断自动化行为，高风险时要求人机验证或直接拒绝 |
| 只回答当前用户需要的 | 只告诉「可用 / 不可用」以及推荐名，不暴露账号状态细节（如是否已删除、是否被封禁） |
| 注册与登录分离防护 | 登录侧的「账号是否存在」提示同样需要限流，否则攻击者会绕过注册侧防护 |

## 12. 容量与延迟估算（量级）

### 容量估算

| 项 | 估算 |
| --- | --- |
| 名字总数 n | ≈ 30 亿（活跃 + 墓碑 + 保留） |
| 平均 key 长度 | ≈ 12 字节 |
| `UsernameIndex` 原始数据 | 30 亿 × ~80 B ≈ 240 GB（不含副本） |
| 布隆过滤器（p = 1%） | ≈ 3.6 GB，k = 7 |
| 布隆过滤器（p = 0.1%） | ≈ 5.4 GB，k = 10 |
| 全量 Hash Set 放内存 | ≈ 200 GB+（含指针、对象开销） |
| 检查 QPS（假设峰值） | ≈ 20 万/s；经漏斗后到 Spanner ≈ 2.4 万/s |

### 各层单次延迟（对数刻度）

<div class="ff-guc-svgwrap ff-guc-svgwrap--compact">
  <svg class="ff-guc-svg" viewBox="0 0 540 300" xmlns="http://www.w3.org/2000/svg">
    <g class="s-m">
      <text x="0" y="28" class="s-m">布隆过滤器</text><rect x="150" y="16" width="36" height="16" rx="3" class="f1"/><text x="194" y="29" class="s-m">~1 µs</text>
      <text x="0" y="66" class="s-m">规则引擎</text><rect x="150" y="54" width="86" height="16" rx="3" class="f1"/><text x="244" y="67" class="s-m">~5 µs</text>
      <text x="0" y="104" class="s-m">进程内缓存</text><rect x="150" y="92" width="157" height="16" rx="3" class="f4"/><text x="315" y="105" class="s-m">~50 µs</text>
      <text x="0" y="142" class="s-m">分布式缓存</text><rect x="150" y="130" width="228" height="16" rx="3" class="f4"/><text x="386" y="143" class="s-m">~0.5 ms</text>
      <text x="0" y="180" class="s-m">Spanner 就近陈旧读</text><rect x="150" y="168" width="283" height="16" rx="3" class="f3"/><text x="441" y="181" class="s-m">~3 ms</text>
      <text x="0" y="218" class="s-m">Spanner 跨区强读</text><rect x="150" y="206" width="319" height="16" rx="3" class="f2"/><text x="477" y="219" class="s-m">~30 ms</text>
      <text x="0" y="256" class="s-m">多区域事务提交</text><rect x="150" y="244" width="346" height="16" rx="3" class="f2"/><text x="455" y="278" class="s-m">~80 ms</text>
    </g>
    <text x="150" y="296" class="s-m">↑ 检查路径大多停在前两层；只有提交才付出事务代价</text>
  </svg>
</div>

## 13. 方案对比

| 方案 | 30 亿条内存 | 查询延迟 | 假阳性 | 假阴性 | 支持删除 | 定位 |
| --- | --- | --- | --- | --- | --- | --- |
| 直接查数据库（LSM / B+树） | 磁盘 ~数百 GB | ms 级 | 无 | 无 | ✓ | **权威数据源**，必须有 |
| Redis Set / Hash 全量 | ~200 GB+ | &lt;1 ms（网络） | 无 | 无 | ✓ | 中等规模可行，此规模成本高 |
| **布隆过滤器** | **~3.6 GB（1%）** | **~1 µs** | 有（可调） | **无** | ✗ | **前置快速否定**，最适合本场景 |
| 计数布隆过滤器 | ~14 GB（4 bit 计数） | ~1 µs | 有 | 无* | ✓ | 需要删除时的替代 |
| 布谷鸟过滤器 | ~4.7 GB（≈0.2%） | ~1 µs | 有 | 无* | ✓ | 需删除 + 低误判率时更优 |
| Trie / FST（有限状态转换器） | 压缩后数十 GB | µs 级 | 无 | 无 | 需重建 | 适合前缀推荐 / 自动补全 |
| Bitmap / 位图 | 不适用（字符串空间远大于整数 ID 空间） | — | — | — | — | — |

> \* 删除未曾插入的元素会破坏结构，导致假阴性，需要严格保证「只删已插入的」。

## 14. 总结：设计要点清单

1. **先定义「同一个」**：规范化（小写、去点、去 `+tag`、统一域名）是查重的前提，规范化 key 贯穿过滤器、缓存和主键。
2. **读写分离的一致性模型**：检查是建议（可陈旧、可误判），提交是权威（强一致事务 + 主键唯一）。
3. **分层漏斗**：规则 → 布隆过滤器 → 已占用缓存 → 数据库，每层尽早给答案，数据库只承担一小部分流量。
4. **布隆过滤器的单向错误**与「一定不存在 ⇒ 可用」的快速路径完美匹配；名字永不删除让它不需要支持删除。
5. **利用业务不对称性**：「已占用」是终态可永久缓存，「可用」交给布隆过滤器即时回答。
6. **派生数据要可重建**：全量快照 + 从快照时间戳重放变更，幂等插入，追平再接流量。
7. **并发由数据库解决**：读写事务 + 锁 / wound-wait，两人抢注必然只有一人成功，另一人拿到推荐名。
8. **安全不可忽视**：会话绑定、限流、风控，防止可用性接口被用来枚举邮箱。

## 参考资料

- Burton H. Bloom. *Space/Time Trade-offs in Hash Coding with Allowable Errors.* CACM, 1970.
- Kirsch & Mitzenmacher. *Less Hashing, Same Performance: Building a Better Bloom Filter.* ESA, 2006.
- Putze, Sanders & Singler. *Cache-, Hash- and Space-Efficient Bloom Filters.* WEA, 2007（分块布隆过滤器）.
- Fan et al. *Cuckoo Filter: Practically Better Than Bloom.* CoNEXT, 2014.
- Chang et al. *Bigtable: A Distributed Storage System for Structured Data.* OSDI, 2006.
- Corbett et al. *Spanner: Google's Globally-Distributed Database.* OSDI, 2012.
- Google Cloud Spanner 文档：读写事务与锁、Stale Reads、Change Streams、TTL（Row Deletion Policy）。
- Google 帐号帮助：Gmail 地址中的点号不影响投递；创建用户名的规则；删除 Gmail 地址后不能再次使用。

<script>
(function () {
  function esc(t) {
    return String(t).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  /* 1. 用户名规范化演示 */
  function canonicalize(input) {
    var steps = [], errors = [];
    var s = (input || "").trim();
    var local = s, domain = "gmail.com", hadDomain = false;
    var at = s.lastIndexOf("@");
    if (at >= 0) { local = s.slice(0, at); domain = s.slice(at + 1); hadDomain = true; }
    var lower = local.toLowerCase();
    domain = domain.toLowerCase();
    steps.push(["转小写", lower + (hadDomain ? "@" + domain : "")]);
    if (domain === "googlemail.com") {
      domain = "gmail.com";
      steps.push(["统一域名", "googlemail.com → gmail.com"]);
    } else if (domain !== "gmail.com") {
      errors.push("非 Gmail 域名（" + domain + "），不适用 Gmail 规范化规则");
    }
    var noPlus = lower, pi = lower.indexOf("+");
    if (pi >= 0) {
      noPlus = lower.slice(0, pi);
      steps.push(["去掉 +tag", noPlus + "  （" + lower.slice(pi) + " 被忽略；注册时不允许输入 +）"]);
    }
    if (!noPlus) errors.push("用户名为空");
    if (/[^a-z0-9.]/.test(noPlus)) errors.push("只允许字母 a-z、数字 0-9 和点号 .");
    if (noPlus.startsWith(".") || noPlus.endsWith(".")) errors.push("不能以点号开头或结尾");
    if (noPlus.indexOf("..") >= 0) errors.push("不能包含连续的点号");
    var key = noPlus.replace(/\./g, "");
    steps.push(["移除点号", key]);
    if (key && (noPlus.length < 6 || noPlus.length > 30)) {
      errors.push("长度需在 6–30 个字符之间（当前 " + noPlus.length + "）");
    }
    return { key: key, steps: steps, errors: errors };
  }

  function variants(key) {
    if (!key) return [];
    var set = new Set();
    set.add(key.charAt(0).toUpperCase() + key.slice(1));
    if (key.length > 3) {
      var mid = Math.ceil(key.length / 2);
      set.add(key.slice(0, mid) + "." + key.slice(mid));
    }
    set.add(key.split("").join(".").slice(0, 40));
    set.add(key + "+news");
    set.add(key.toUpperCase() + "@googlemail.com");
    return Array.from(set);
  }

  var canonIn = document.getElementById("canonIn");
  var canonOut = document.getElementById("canonOut");
  function renderCanon() {
    if (!canonIn || !canonOut) return;
    var r = canonicalize(canonIn.value);
    var h = "";
    r.steps.forEach(function (st, i) {
      h += '<div class="ff-guc-step"><span class="ff-guc-pill">' + (i + 1) + ". " + st[0] + "</span><code>" + esc(st[1]) + "</code></div>";
    });
    h += '<div class="ff-guc-box-ok">canonical key = <code><strong>' + esc(r.key || "∅") + "</strong></code></div>";
    if (r.errors.length) {
      h += '<div class="ff-guc-box-err">⚠️ ' + r.errors.map(esc).join("；") + "</div>";
    }
    var vs = variants(r.key);
    if (vs.length) {
      h += '<div style="margin-top:0.55rem;font-size:0.8rem;color:var(--ff-text-secondary);">以下写法都会映射到同一个 key（同一个邮箱）：' +
        vs.map(function (x) { return "<code>" + esc(x) + "</code>"; }).join(" ") + "</div>";
    }
    canonOut.innerHTML = h;
  }
  if (canonIn) {
    canonIn.addEventListener("input", renderCanon);
    renderCanon();
  }

  /* 2. 布隆过滤器交互演示 */
  var M = 64, K = 3;
  var bits = new Uint8Array(M), added = new Set(), lastPos = [], lastMode = "";
  function fnv(str, seed) {
    var h = (0x811c9dc5 ^ seed) >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d) >>> 0;
    h ^= h >>> 12;
    return h >>> 0;
  }
  function positions(s) {
    var h1 = fnv(s, 0), h2 = (fnv(s, 0x5bd1e995) | 1) >>> 0;
    var p = [];
    for (var i = 0; i < K; i++) p.push(((h1 + Math.imul(i, h2)) >>> 0) % M);
    return p;
  }
  var bfGrid = document.getElementById("bfGrid");
  var bfMsg = document.getElementById("bfMsg");
  var bfIn = document.getElementById("bfIn");
  function renderBloom() {
    if (!bfGrid) return;
    var h = "";
    for (var i = 0; i < M; i++) {
      var cls = "ff-guc-bit" + (bits[i] ? " on" : "");
      if (lastPos.indexOf(i) >= 0) {
        cls += lastMode === "add" ? " hit-add" : (bits[i] ? " hit-q1" : " hit-q0");
      }
      h += '<div class="' + cls + '"><span class="ix">' + i + '</span><span class="v">' + bits[i] + "</span></div>";
    }
    bfGrid.innerHTML = h;
    var n = added.size, ones = 0;
    for (var j = 0; j < M; j++) ones += bits[j];
    var bfN = document.getElementById("bfN");
    var bfFill = document.getElementById("bfFill");
    var bfFpr = document.getElementById("bfFpr");
    if (bfN) bfN.textContent = String(n);
    if (bfFill) bfFill.textContent = ((ones / M) * 100).toFixed(1) + "%";
    if (bfFpr) bfFpr.textContent = (Math.pow(1 - Math.exp((-K * n) / M), K) * 100).toFixed(2) + "%";
  }
  function setMsg(html) { if (bfMsg) bfMsg.innerHTML = html; }
  function getKey() {
    if (!bfIn) return null;
    var r = canonicalize(bfIn.value);
    if (!r.key) { setMsg("请输入用户名"); return null; }
    return r.key;
  }
  function addKey(k) {
    positions(k).forEach(function (p) { bits[p] = 1; });
    added.add(k);
  }
  function initBloom() {
    bits = new Uint8Array(M);
    added = new Set();
    lastPos = [];
    lastMode = "";
    ["zhangsan", "lisi2026", "wangwu", "johnsmith", "alice.wang"].forEach(function (x) {
      addKey(canonicalize(x).key);
    });
    renderBloom();
    setMsg("已预置注册：<code>zhangsan, lisi2026, wangwu, johnsmith, alicewang</code>。试试检查 <code>Zhang.San</code>（规范化后等于 zhangsan）或任意新名字。");
  }
  var bfAddBtn = document.getElementById("bfAdd");
  var bfQueryBtn = document.getElementById("bfQuery");
  var bfRandBtn = document.getElementById("bfRand");
  var bfResetBtn = document.getElementById("bfReset");
  if (bfAddBtn) {
    bfAddBtn.onclick = function () {
      var k = getKey(); if (!k) return;
      lastPos = positions(k); lastMode = "add";
      var existed = added.has(k);
      addKey(k);
      renderBloom();
      setMsg("注册 <code>" + esc(k) + "</code>：h₁..h₃ → 位 <code>[" + lastPos.join(", ") + "]</code> 置 1（绿框）" + (existed ? "（已存在，重复插入是幂等的）" : ""));
    };
  }
  if (bfQueryBtn) {
    bfQueryBtn.onclick = function () {
      var k = getKey(); if (!k) return;
      lastPos = positions(k); lastMode = "query";
      renderBloom();
      var zero = lastPos.filter(function (p) { return !bits[p]; });
      var h = "检查 <code>" + esc(k) + "</code>：位 <code>[" + lastPos.join(", ") + "]</code> → ";
      if (zero.length) {
        h += "位 <code>" + zero.join(", ") + '</code> 为 0（红框）⇒ <strong style="color:#16a34a;">✅ 一定未注册</strong>，直接返回「可用」，无需查库。';
      } else if (added.has(k)) {
        h += '全为 1（黄框）⇒ <strong style="color:#d97706;">⚠️ 可能已注册</strong> → 查 Spanner 确认：<strong>确实已注册</strong>（真阳性）。';
      } else {
        h += '全为 1（黄框）⇒ <strong style="color:#d97706;">⚠️ 可能已注册</strong> → 查 Spanner：<strong style="color:#e11d48;">实际并未注册！这就是假阳性</strong>。代价只是多一次查库，最终答案仍然正确。';
      }
      setMsg(h);
    };
  }
  var syll = ["zhang","wang","li","liu","chen","yang","huang","zhao","wu","zhou","xu","sun","ma","zhu","hu","guo","he","lin","luo","gao","wei","fang","jie","ming","hua","qiang","jun","yan","ting","lei"];
  if (bfRandBtn) {
    bfRandBtn.onclick = function () {
      var list = [];
      for (var i = 0; i < 15; i++) {
        var k = syll[(Math.random() * syll.length) | 0] + syll[(Math.random() * syll.length) | 0] + ((Math.random() * 1000) | 0);
        addKey(k);
        list.push(k);
      }
      lastPos = [];
      renderBloom();
      setMsg("随机注册了 15 个：<code>" + list.join(", ") + "</code><br>现在去查询几个没注册过的名字，看看假阳性的概率。");
    };
  }
  if (bfResetBtn) bfResetBtn.onclick = initBloom;
  if (bfGrid) initBloom();

  /* 3. 容量计算器 */
  var cN = document.getElementById("cN");
  var cP = document.getElementById("cP");
  var cOut = document.getElementById("cOut");
  var cBars = document.getElementById("cBars");
  function fmtBytes(b) {
    var u = ["B", "KB", "MB", "GB", "TB"], i = 0;
    while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
    return b.toFixed(b < 10 ? 2 : 1) + " " + u[i];
  }
  function calc() {
    if (!cN || !cP || !cOut || !cBars) return;
    var n = Math.max(0.0001, parseFloat(cN.value) || 0) * 1e8;
    var p = parseFloat(cP.value);
    var ln2 = Math.LN2;
    var m = (-n * Math.log(p)) / (ln2 * ln2);
    var k = Math.max(1, Math.round((m / n) * ln2));
    var bytes = m / 8, setBytes = n * 64;
    function card(t, v) {
      return '<div class="ff-guc-mini"><div style="font-size:0.75rem;color:var(--ff-text-tertiary);">' + t + '</div><div style="margin-top:0.25rem;font-size:1.1rem;font-weight:750;font-family:var(--ff-font-mono);">' + v + "</div></div>";
    }
    cOut.innerHTML =
      card("位数组大小 m", (m / 1e9).toFixed(2) + " Gbit") +
      card("内存占用", fmtBytes(bytes)) +
      card("最优哈希数 k", k) +
      card("每元素比特数", (m / n).toFixed(2) + " bit");
    function bar(label, val, cls) {
      var pct = Math.max(1, (val / setBytes) * 100);
      return '<div class="ff-guc-bar-row"><span class="ff-guc-bar-label">' + label + '</span><div class="ff-guc-bar-track"><div class="ff-guc-bar-fill ' + cls + '" style="width:' + pct + '%"></div></div><span class="ff-guc-bar-val">' + fmtBytes(val) + "</span></div>";
    }
    cBars.innerHTML =
      bar("布隆过滤器", bytes, "ff-guc-bar-fill--sky") +
      bar("全量 Hash Set (~64B/条)", setBytes, "ff-guc-bar-fill--coral") +
      '<div style="color:var(--ff-text-secondary);">布隆过滤器约为全量集合的 <strong>' + ((bytes / setBytes) * 100).toFixed(1) + "%</strong>，与字符串长度无关——这是它的关键优势。</div>";
  }
  if (cN && cP) {
    cN.addEventListener("input", calc);
    cP.addEventListener("change", calc);
    calc();
  }
})();
</script>
