// Differentiated Collection & Full-Page Reader Engine
// - List pages (/explore/, /blog/): Time -> Tag two-level grouping, multi-dimensional filters,
//   sessionStorage filter & scroll persistence, direct 1-click navigation to full standalone pages.
// - Standalone pages: Restored filtered Prev/Next sequence, Font Size A-/A/A+, Focus Reading toggle,
//   Lightbox image zoom, interactive tutorial checklists, and one-click share URL toast.
(function () {
  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  let toastTimer = 0;
  function showToast(message) {
    let toast = document.getElementById("ffToast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "ffToast";
      toast.className = "ff-toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.dataset.visible = "true";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.dataset.visible = "false";
    }, 2100);
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => showToast(successMsg))
        .catch(() => fallbackCopy(text, successMsg));
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast(successMsg);
    } catch {
      // ignore
    }
    document.body.removeChild(ta);
  }

  function storageKey(lang, kind) {
    return `ff-col-state:${lang || "zh-cn"}:${kind || "archive"}`;
  }

  function readSavedState(lang, kind) {
    try {
      const raw = sessionStorage.getItem(storageKey(lang, kind));
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeSavedState(lang, kind, data) {
    try {
      sessionStorage.setItem(storageKey(lang, kind), JSON.stringify(data));
    } catch {
      // ignore
    }
  }

  function clearSavedState(lang, kind) {
    try {
      sessionStorage.removeItem(storageKey(lang, kind));
    } catch {
      // ignore
    }
  }

  // Global Image Lightbox
  let lightboxEl = null;
  function openLightbox(src, caption) {
    if (!lightboxEl) {
      lightboxEl = document.createElement("div");
      lightboxEl.id = "ffLightbox";
      lightboxEl.className = "ff-lightbox";
      lightboxEl.setAttribute("role", "dialog");
      lightboxEl.setAttribute("aria-modal", "true");
      lightboxEl.innerHTML = `<img alt="" /><div class="ff-lightbox-caption"></div>`;
      lightboxEl.addEventListener("click", closeLightbox);
      document.body.appendChild(lightboxEl);
    }
    const img = lightboxEl.querySelector("img");
    const cap = lightboxEl.querySelector(".ff-lightbox-caption");
    img.src = src;
    img.alt = caption || "";
    cap.textContent = caption || "";
    cap.style.display = caption ? "block" : "none";
    lightboxEl.dataset.open = "true";
  }

  function closeLightbox() {
    if (lightboxEl) lightboxEl.dataset.open = "false";
  }

  document.addEventListener("DOMContentLoaded", function () {
    // -----------------------------------------------------------------------
    // 1. Global enhancements (Image Lightbox, Share Copy, Interactive Tasks)
    // -----------------------------------------------------------------------
    document.addEventListener("click", (e) => {
      const zoomImg = e.target.closest("img[data-ff-zoomable]");
      if (zoomImg) {
        e.preventDefault();
        openLightbox(zoomImg.currentSrc || zoomImg.src, zoomImg.title || zoomImg.alt || "");
        return;
      }

      const copyUrlBtn = e.target.closest("[data-ff-copy-url]");
      if (copyUrlBtn) {
        e.preventDefault();
        const url = copyUrlBtn.dataset.ffCopyUrl || window.location.href;
        const msg = copyUrlBtn.dataset.ffCopyMsg || "已复制分享链接 ✓";
        copyText(url, msg);
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && lightboxEl && lightboxEl.dataset.open === "true") {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeLightbox();
      }
    });

    document.querySelectorAll('.ff-prose--explore input[type="checkbox"][disabled]').forEach((cb) => {
      cb.removeAttribute("disabled");
    });

    // -----------------------------------------------------------------------
    // 2. Standalone Article Page Controller (Font Size, Focus Mode, Filtered Prev/Next)
    // -----------------------------------------------------------------------
    const singleRoot = document.querySelector("[data-ff-single]");
    if (singleRoot) {
      const singleKind = singleRoot.dataset.ffSingleKind || "archive";
      const singleLang = singleRoot.dataset.ffSingleLang || document.documentElement.lang || "zh-cn";
      const currentUrl = singleRoot.dataset.ffSingleUrl || window.location.pathname;
      const proseEl = singleRoot.querySelector("[data-ff-single-prose]");

      // Archive reading font-size switcher (persisted in localStorage)
      const fontButtons = Array.from(singleRoot.querySelectorAll("[data-ff-font]"));
      if (proseEl && fontButtons.length) {
        const savedFont = localStorage.getItem("ff-read-font") || "md";
        function applyFontSize(sz) {
          proseEl.dataset.fontSize = sz;
          fontButtons.forEach((btn) => {
            btn.dataset.active = btn.dataset.ffFont === sz ? "true" : "false";
          });
          try {
            localStorage.setItem("ff-read-font", sz);
          } catch {
            // ignore
          }
        }
        applyFontSize(savedFont);
        fontButtons.forEach((btn) => {
          btn.addEventListener("click", () => applyFontSize(btn.dataset.ffFont || "md"));
        });
      }

      // Archive Focus Reading Mode toggle (hides right TOC & centers reading canvas)
      const focusToggle = singleRoot.querySelector("[data-ff-focus-toggle]");
      if (focusToggle) {
        const savedFocus = localStorage.getItem("ff-read-focus") === "true";
        function applyFocusMode(active) {
          singleRoot.dataset.focusMode = active ? "true" : "false";
          focusToggle.setAttribute("aria-pressed", active ? "true" : "false");
          try {
            localStorage.setItem("ff-read-focus", active ? "true" : "false");
          } catch {
            // ignore
          }
        }
        applyFocusMode(savedFocus);
        focusToggle.addEventListener("click", () => {
          applyFocusMode(singleRoot.dataset.focusMode !== "true");
        });
      }

      // Sync Prev/Next buttons with the user's last filtered list sequence if present
      const saved = readSavedState(singleLang, singleKind);
      if (saved && Array.isArray(saved.order) && saved.order.length > 0) {
        const norm = (u) => String(u || "").replace(/\/+$/, "");
        const idx = saved.order.findIndex((item) => norm(item.url) === norm(currentUrl));
        if (idx !== -1) {
          const prevItem = idx > 0 ? saved.order[idx - 1] : null;
          const nextItem = idx < saved.order.length - 1 ? saved.order[idx + 1] : null;

          const topPrev = singleRoot.querySelector("[data-ff-single-prev]");
          const topNext = singleRoot.querySelector("[data-ff-single-next]");
          const botPrev = singleRoot.querySelector("[data-ff-pager-prev]");
          const botNext = singleRoot.querySelector("[data-ff-pager-next]");

          function syncTopBtn(el, item, labelPrefix) {
            if (!el) return;
            if (item) {
              el.setAttribute("href", item.url);
              el.setAttribute("title", `${labelPrefix}: ${item.title}`);
              el.removeAttribute("aria-disabled");
              el.classList.remove("ff-nav-pill-disabled");
            } else {
              el.removeAttribute("href");
              el.setAttribute("aria-disabled", "true");
              el.classList.add("ff-nav-pill-disabled");
            }
          }

          function syncBotCard(el, item) {
            if (!el) return;
            if (item) {
              el.setAttribute("href", item.url);
              const titleNode = el.querySelector("[data-ff-pager-title]");
              if (titleNode) titleNode.textContent = item.title;
              el.hidden = false;
            } else {
              el.hidden = true;
            }
          }

          const prevLabel = (topPrev && topPrev.dataset.ffLabel) || "上一篇";
          const nextLabel = (topNext && topNext.dataset.ffLabel) || "下一篇";
          syncTopBtn(topPrev, prevItem, prevLabel);
          syncTopBtn(topNext, nextItem, nextLabel);
          syncBotCard(botPrev, prevItem);
          syncBotCard(botNext, nextItem);
        }
      }

      // Mark "Back to Section" click so list page restores scroll position cleanly
      const backBtn = singleRoot.querySelector("[data-ff-back-section]");
      if (backBtn) {
        backBtn.addEventListener("click", () => {
          try {
            sessionStorage.setItem(`ff-col-restore-scroll:${singleLang}:${singleKind}`, "1");
          } catch {
            // ignore
          }
        });
      }
    }

    // -----------------------------------------------------------------------
    // 3. Collection List Controller (/explore/, /blog/)
    // -----------------------------------------------------------------------
    const root = document.querySelector("[data-ff-collection]");
    const dataEl = document.getElementById("ff-collection-data");
    if (!root || !dataEl) return;

    let payload = {};
    try {
      payload = JSON.parse(dataEl.textContent || "{}");
    } catch {
      return;
    }

    const kind = payload.kind || root.dataset.ffKind || "archive";
    const lang = payload.lang || document.documentElement.lang || "zh-cn";
    const isExplore = kind === "explore";
    const entries = Array.isArray(payload.entries) ? payload.entries : [];
    const i18n = payload.i18n || {};

    const resultsEl = root.querySelector("[data-ff-col-results]");
    const countEl = root.querySelector("[data-ff-col-count]");
    const yearPillsEl = root.querySelector("[data-ff-year-pills]");
    const tagPillsEl = root.querySelector("[data-ff-tag-pills]");
    const searchInput = root.querySelector("[data-ff-col-search]");
    const resetBtn = root.querySelector("[data-ff-col-reset]");
    const featuredToggle = root.querySelector("[data-ff-featured-toggle]");
    const modeButtons = Array.from(root.querySelectorAll("[data-ff-group-mode]"));

    const yearCounts = new Map();
    const tagCounts = new Map();
    entries.forEach((e) => {
      yearCounts.set(e.year, (yearCounts.get(e.year) || 0) + 1);
      (e.tags || []).forEach((t) => {
        tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
      });
    });

    const sortedYears = Array.from(yearCounts.keys()).sort((a, b) => b.localeCompare(a));
    const sortedTags = Array.from(tagCounts.keys()).sort((a, b) => {
      const diff = (tagCounts.get(b) || 0) - (tagCounts.get(a) || 0);
      return diff !== 0 ? diff : a.localeCompare(b);
    });

    const state = {
      mode: "time-tag",
      year: "",
      tag: "",
      query: "",
      featuredOnly: false
    };

    let filteredEntries = entries.slice();

    function persistCurrentState(includeScroll) {
      writeSavedState(lang, kind, {
        mode: state.mode,
        year: state.year,
        tag: state.tag,
        query: state.query,
        featuredOnly: state.featuredOnly,
        scrollY: includeScroll ? window.scrollY || 0 : 0,
        order: filteredEntries.map((e) => ({ url: e.url, title: e.title }))
      });
    }

    function formatCount(shown, total) {
      const tpl = i18n.countTpl || "Showing %d / %d";
      let idx = 0;
      return tpl.replace(/%d/g, () => String(idx++ === 0 ? shown : total));
    }

    function formatReadMin(min) {
      const tpl = i18n.readMinutesTpl || "%d min read";
      return tpl.replace("%d", String(min || 1));
    }

    function renderFilterPills() {
      if (yearPillsEl) {
        let html = `<button type="button" class="ff-filter-pill" data-ff-pick-year="" data-active="${state.year === "" ? "true" : "false"}">${escapeHtml(i18n.allYears || "全部年份")}</button>`;
        sortedYears.forEach((yr) => {
          const active = state.year === yr;
          html += `<button type="button" class="ff-filter-pill" data-ff-pick-year="${escapeHtml(yr)}" data-active="${active ? "true" : "false"}"><span>${escapeHtml(yr)}</span><span class="ff-filter-pill-num">${yearCounts.get(yr)}</span></button>`;
        });
        yearPillsEl.innerHTML = html;
      }

      if (tagPillsEl) {
        let html = `<button type="button" class="ff-filter-pill" data-ff-pick-tag="" data-active="${state.tag === "" ? "true" : "false"}">${escapeHtml(i18n.allTags || "全部标签")}</button>`;
        sortedTags.forEach((tg) => {
          const active = state.tag === tg;
          html += `<button type="button" class="ff-filter-pill" data-ff-pick-tag="${escapeHtml(tg)}" data-active="${active ? "true" : "false"}"><span>#${escapeHtml(tg)}</span><span class="ff-filter-pill-num">${tagCounts.get(tg)}</span></button>`;
        });
        tagPillsEl.innerHTML = html;
      }

      modeButtons.forEach((btn) => {
        const isCurrent = btn.dataset.ffGroupMode === state.mode;
        btn.dataset.active = isCurrent ? "true" : "false";
        btn.setAttribute("aria-selected", isCurrent ? "true" : "false");
      });

      if (featuredToggle) {
        featuredToggle.setAttribute("aria-pressed", state.featuredOnly ? "true" : "false");
      }

      const hasFilters = Boolean(state.year || state.tag || state.query.trim() || state.featuredOnly);
      if (resetBtn) resetBtn.hidden = !hasFilters;
    }

    function computeFiltered() {
      const q = state.query.trim().toLowerCase();
      return entries.filter((e) => {
        if (state.year && e.year !== state.year) return false;
        if (state.tag && !(e.tags || []).includes(state.tag)) return false;
        if (state.featuredOnly && !e.featured) return false;
        if (q) {
          const hay = [
            e.title,
            e.description,
            (e.tags || []).join(" "),
            e.year,
            e.date,
            e.author,
            e.source,
            (e.takeaways || []).join(" "),
            e.difficulty
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
    }

    function renderExploreCard(entry) {
      const tagsHtml = (entry.tags || [])
        .map(
          (t) =>
            `<button type="button" class="ff-card-tag-btn" data-ff-card-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`
        )
        .join("");

      const mediaBadges = [];
      if (entry.hasVideo) mediaBadges.push(`<span class="ff-media-pill${entry.cover || entry.video ? "" : " ff-media-pill--soft"}">▶ ${escapeHtml(i18n.mediaHasVideo || "含短视频")}</span>`);
      if (entry.hasImages) mediaBadges.push(`<span class="ff-media-pill${entry.cover || entry.video ? "" : " ff-media-pill--soft"}">🖼 ${escapeHtml(i18n.mediaHasImg || "含图文")}</span>`);
      if (entry.hasLinks) mediaBadges.push(`<span class="ff-media-pill${entry.cover || entry.video ? "" : " ff-media-pill--soft"}">🔗 ${escapeHtml(i18n.mediaHasLinks || "含直达链接")}</span>`);

      let mediaHeader = "";
      if (entry.video) {
        mediaHeader = `
          <div class="ff-tutorial-media">
            <video src="${escapeHtml(entry.video)}" ${entry.cover ? `poster="${escapeHtml(entry.cover)}"` : ""} muted loop playsinline preload="metadata" data-ff-hover-video></video>
            ${mediaBadges.length ? `<div class="ff-tutorial-media-badges">${mediaBadges.join("")}</div>` : ""}
          </div>
        `;
      } else if (entry.cover) {
        mediaHeader = `
          <div class="ff-tutorial-media">
            <img src="${escapeHtml(entry.cover)}" alt="${escapeHtml(entry.title)}" loading="lazy" />
            ${mediaBadges.length ? `<div class="ff-tutorial-media-badges">${mediaBadges.join("")}</div>` : ""}
          </div>
        `;
      }

      const metaChips = [];
      if (entry.difficulty) metaChips.push(`<span class="ff-tutorial-chip">${escapeHtml(entry.difficulty)}</span>`);
      if (entry.duration) metaChips.push(`<span class="ff-tutorial-chip">${escapeHtml(entry.duration)}</span>`);
      if (!entry.cover && !entry.video && mediaBadges.length) {
        metaChips.push(...mediaBadges);
      }

      return `
        <article class="ff-glass-card ff-tutorial-card" data-ff-card-href="${escapeHtml(entry.url)}">
          ${mediaHeader}
          <div class="ff-tutorial-body">
            <div>
              <div class="ff-tutorial-top-meta">
                <div class="ff-tutorial-chips">${metaChips.join("")}</div>
                <span class="ff-col-card-date">${escapeHtml(entry.dateDisplay || entry.date || entry.year)}</span>
              </div>
              <h3 class="ff-col-card-title">
                <a href="${escapeHtml(entry.url)}" class="ff-card-title-link" data-ff-nav-entry>${escapeHtml(entry.title)}</a>
              </h3>
              ${entry.description ? `<p class="ff-col-card-desc">${escapeHtml(entry.description)}</p>` : ""}
            </div>
            <div class="ff-col-card-foot">
              <div class="ff-col-card-tags">${tagsHtml}</div>
              <div class="ff-card-actions">
                <button type="button" class="ff-card-share-btn" data-ff-share-url="${escapeHtml(entry.url)}" title="${escapeHtml(i18n.shareGuide || "分享链接")}">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                  </svg>
                  <span>${escapeHtml(i18n.shareGuide || "分享链接")}</span>
                </button>
                <a href="${escapeHtml(entry.url)}" class="ff-col-card-open" data-ff-nav-entry>
                  <span>${escapeHtml(i18n.viewGuide || "查看教程")}</span>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M5 12h14" />
                    <path d="m12 5 7 7-7 7" />
                  </svg>
                </a>
              </div>
            </div>
          </div>
        </article>
      `;
    }

    function renderArchiveCard(entry) {
      const tagsHtml = (entry.tags || [])
        .map(
          (t) =>
            `<button type="button" class="ff-card-tag-btn" data-ff-card-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`
        )
        .join("");

      const metaParts = [];
      if (entry.featured) {
        metaParts.push(`<span class="ff-featured-badge">★ ${escapeHtml(i18n.featuredBadge || "精选")}</span>`);
      }
      metaParts.push(`<span class="ff-col-card-date">${escapeHtml(entry.dateDisplay || entry.date || entry.year)}</span>`);
      if (entry.author || entry.source) {
        const attr = [entry.author, entry.source].filter(Boolean).join(" · ");
        metaParts.push(`<span class="ff-reading-dot">·</span><span class="ff-reading-source">${escapeHtml(attr)}</span>`);
      }
      metaParts.push(`<span class="ff-reading-dot">·</span><span>${escapeHtml(formatReadMin(entry.readMinutes))}</span>`);

      const highlightText =
        entry.takeaways && entry.takeaways.length > 0 ? entry.takeaways[0] : entry.description || "";

      return `
        <article class="ff-glass-card ff-reading-card" data-ff-card-href="${escapeHtml(entry.url)}">
          <div class="ff-reading-card-main">
            <div class="ff-reading-meta-strip">${metaParts.join("")}</div>
            <h3 class="ff-col-card-title">
              <a href="${escapeHtml(entry.url)}" class="ff-card-title-link" data-ff-nav-entry>${escapeHtml(entry.title)}</a>
            </h3>
            ${highlightText ? `<p class="ff-reading-takeaway">${escapeHtml(highlightText)}</p>` : ""}
            <div class="ff-col-card-tags" style="margin-top: 0.35rem;">${tagsHtml}</div>
          </div>
          <div class="ff-reading-card-side">
            ${
              entry.sourceUrl
                ? `<a href="${escapeHtml(entry.sourceUrl)}" target="_blank" rel="noreferrer" class="ff-reading-ext-link" data-ff-stop-card>
                     <span>${escapeHtml(i18n.sourceOriginal || "原文链接")}</span>
                     <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                       <path d="M7 17 17 7" />
                       <path d="M7 7h10v10" />
                     </svg>
                   </a>`
                : `<span></span>`
            }
            <a href="${escapeHtml(entry.url)}" class="ff-col-card-open" data-ff-nav-entry>
              <span>${escapeHtml(i18n.quickRead || "开始阅读")}</span>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M5 12h14" />
                <path d="m12 5 7 7-7 7" />
              </svg>
            </a>
          </div>
        </article>
      `;
    }

    function renderGroupItems(items) {
      if (isExplore) {
        return `<div class="ff-col-grid">${items.map(renderExploreCard).join("")}</div>`;
      }
      return `<div class="ff-reading-list">${items.map(renderArchiveCard).join("")}</div>`;
    }

    function renderResults() {
      filteredEntries = computeFiltered();
      if (countEl) {
        countEl.textContent = formatCount(filteredEntries.length, entries.length);
      }
      if (!resultsEl) return;

      if (filteredEntries.length === 0) {
        resultsEl.innerHTML = `<div class="ff-glass-card ff-col-empty">${escapeHtml(i18n.empty || "没有符合当前筛选条件的内容")}</div>`;
        persistCurrentState(false);
        return;
      }

      const itemsUnit = i18n.itemsUnit || "条";
      const yearSuffix = i18n.yearSuffix || "";
      let html = "";

      if (state.mode === "flat") {
        html = renderGroupItems(filteredEntries);
      } else if (state.mode === "time-tag") {
        const byYear = new Map();
        filteredEntries.forEach((e) => {
          if (!byYear.has(e.year)) byYear.set(e.year, []);
          byYear.get(e.year).push(e);
        });

        Array.from(byYear.keys())
          .sort((a, b) => b.localeCompare(a))
          .forEach((yr) => {
            const yrItems = byYear.get(yr);
            const byTag = new Map();
            yrItems.forEach((e) => {
              const bucketTag =
                state.tag && (e.tags || []).includes(state.tag)
                  ? state.tag
                  : (e.tags && e.tags[0]) || i18n.untagged || "未分类";
              if (!byTag.has(bucketTag)) byTag.set(bucketTag, []);
              byTag.get(bucketTag).push(e);
            });

            const l2Html = Array.from(byTag.entries())
              .map(
                ([tg, items]) => `
                  <div class="ff-l2-group">
                    <div class="ff-l2-head">
                      <span class="ff-l2-badge">#${escapeHtml(tg)}</span>
                      <span class="ff-l2-count">${items.length} ${escapeHtml(itemsUnit)}</span>
                    </div>
                    ${renderGroupItems(items)}
                  </div>
                `
              )
              .join("");

            const yearTitle = /^\d{4}$/.test(yr) ? `${yr}${yearSuffix}` : yr;
            html += `
              <section class="ff-l1-group">
                <div class="ff-l1-head">
                  <h2 class="ff-l1-title">${escapeHtml(yearTitle)}</h2>
                  <span class="ff-l1-line" aria-hidden="true"></span>
                  <span class="ff-l1-count">${yrItems.length} ${escapeHtml(itemsUnit)}</span>
                </div>
                ${l2Html}
              </section>
            `;
          });
      } else if (state.mode === "tag-time") {
        const byTag = new Map();
        filteredEntries.forEach((e) => {
          const targetTags =
            state.tag && (e.tags || []).includes(state.tag)
              ? [state.tag]
              : e.tags && e.tags.length
                ? e.tags
                : [i18n.untagged || "未分类"];
          targetTags.forEach((tg) => {
            if (!byTag.has(tg)) byTag.set(tg, []);
            byTag.get(tg).push(e);
          });
        });

        Array.from(byTag.keys())
          .sort((a, b) => {
            const diff = byTag.get(b).length - byTag.get(a).length;
            return diff !== 0 ? diff : a.localeCompare(b);
          })
          .forEach((tg) => {
            const tagItems = byTag.get(tg);
            const byYear = new Map();
            tagItems.forEach((e) => {
              if (!byYear.has(e.year)) byYear.set(e.year, []);
              byYear.get(e.year).push(e);
            });

            const l2Html = Array.from(byYear.keys())
              .sort((a, b) => b.localeCompare(a))
              .map((yr) => {
                const items = byYear.get(yr);
                const yearLabel = /^\d{4}$/.test(yr) ? `${yr}${yearSuffix}` : yr;
                return `
                  <div class="ff-l2-group">
                    <div class="ff-l2-head">
                      <span class="ff-l2-badge">${escapeHtml(yearLabel)}</span>
                      <span class="ff-l2-count">${items.length} ${escapeHtml(itemsUnit)}</span>
                    </div>
                    ${renderGroupItems(items)}
                  </div>
                `;
              })
              .join("");

            html += `
              <section class="ff-l1-group">
                <div class="ff-l1-head">
                  <h2 class="ff-l1-title">#${escapeHtml(tg)}</h2>
                  <span class="ff-l1-line" aria-hidden="true"></span>
                  <span class="ff-l1-count">${tagItems.length} ${escapeHtml(itemsUnit)}</span>
                </div>
                ${l2Html}
              </section>
            `;
          });
      }

      resultsEl.innerHTML = html;
      persistCurrentState(false);

      if (isExplore) {
        resultsEl.querySelectorAll("video[data-ff-hover-video]").forEach((vid) => {
          const card = vid.closest(".ff-tutorial-card");
          if (!card) return;
          card.addEventListener("mouseenter", () => vid.play().catch(() => {}));
          card.addEventListener("mouseleave", () => {
            vid.pause();
            vid.currentTime = 0;
          });
        });
      }
    }

    // Bind filter controls
    modeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.mode = btn.dataset.ffGroupMode || "time-tag";
        renderFilterPills();
        renderResults();
      });
    });

    if (featuredToggle) {
      featuredToggle.addEventListener("click", () => {
        state.featuredOnly = !state.featuredOnly;
        renderFilterPills();
        renderResults();
      });
    }

    if (yearPillsEl) {
      yearPillsEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ff-pick-year]");
        if (!btn) return;
        const val = btn.dataset.ffPickYear || "";
        state.year = state.year === val ? "" : val;
        renderFilterPills();
        renderResults();
      });
    }

    if (tagPillsEl) {
      tagPillsEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ff-pick-tag]");
        if (!btn) return;
        const val = btn.dataset.ffPickTag || "";
        state.tag = state.tag === val ? "" : val;
        renderFilterPills();
        renderResults();
      });
    }

    if (searchInput) {
      searchInput.addEventListener("input", () => {
        state.query = searchInput.value || "";
        renderFilterPills();
        renderResults();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.mode = "time-tag";
        state.year = "";
        state.tag = "";
        state.query = "";
        state.featuredOnly = false;
        if (searchInput) searchInput.value = "";
        clearSavedState(lang, kind);
        renderFilterPills();
        renderResults();
      });
    }

    if (resultsEl) {
      resultsEl.addEventListener("click", (e) => {
        if (e.target.closest("[data-ff-stop-card]")) return;

        const shareBtn = e.target.closest("[data-ff-share-url]");
        if (shareBtn) {
          e.preventDefault();
          e.stopPropagation();
          const shareUrl = `${window.location.origin}${shareBtn.dataset.ffShareUrl}`;
          copyText(shareUrl, i18n.shareCopied || "已复制分享链接 ✓");
          return;
        }

        const tagBtn = e.target.closest("[data-ff-card-tag]");
        if (tagBtn) {
          e.preventDefault();
          e.stopPropagation();
          const tg = tagBtn.dataset.ffCardTag || "";
          state.tag = state.tag === tg ? "" : tg;
          renderFilterPills();
          renderResults();
          return;
        }

        const directLink = e.target.closest("[data-ff-nav-entry]");
        if (directLink) {
          persistCurrentState(true);
          return;
        }

        const card = e.target.closest("[data-ff-card-href]");
        if (card && !e.target.closest("a, button")) {
          persistCurrentState(true);
          const href = card.dataset.ffCardHref;
          if (href) {
            if (e.metaKey || e.ctrlKey) {
              window.open(href, "_blank", "noopener");
            } else {
              window.location.href = href;
            }
          }
        }
      });
    }

    // Initialize state: URL params take precedence; otherwise restore saved session state
    const params = new URLSearchParams(window.location.search);
    const paramYear = params.get("year");
    const paramTag = params.get("tag");
    const saved = readSavedState(lang, kind);

    if (paramYear || paramTag) {
      if (paramYear && sortedYears.includes(paramYear)) state.year = paramYear;
      if (paramTag && sortedTags.includes(paramTag)) state.tag = paramTag;
    } else if (saved) {
      if (["time-tag", "tag-time", "flat"].includes(saved.mode)) state.mode = saved.mode;
      if (saved.year && sortedYears.includes(saved.year)) state.year = saved.year;
      if (saved.tag && sortedTags.includes(saved.tag)) state.tag = saved.tag;
      if (typeof saved.query === "string") {
        state.query = saved.query;
        if (searchInput) searchInput.value = saved.query;
      }
      if (typeof saved.featuredOnly === "boolean") state.featuredOnly = saved.featuredOnly;
    }

    renderFilterPills();
    renderResults();

    // Restore vertical scroll position smoothly when returning via "Back to Section"
    try {
      const scrollFlagKey = `ff-col-restore-scroll:${lang}:${kind}`;
      if (sessionStorage.getItem(scrollFlagKey) === "1") {
        sessionStorage.removeItem(scrollFlagKey);
        if (saved && typeof saved.scrollY === "number" && saved.scrollY > 0) {
          requestAnimationFrame(() => window.scrollTo(0, saved.scrollY));
        }
      }
    } catch {
      // ignore
    }
  });
})();
