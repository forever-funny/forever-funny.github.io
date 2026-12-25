// macOS Spotlight-Grade Frosted Glass Command Palette (Zero external CDN dependencies)
(function () {
  function readConfig() {
    const el = document.getElementById("ff-site-config");
    if (!el) return {};
    try {
      return JSON.parse(el.textContent || "{}");
    } catch {
      return {};
    }
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function highlightTerms(text, terms) {
    if (!text) return "";
    let safe = escapeHtml(text);
    if (!terms.length) return safe;
    const escaped = terms
      .filter((t) => t.length > 0)
      .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (!escaped.length) return safe;
    const regex = new RegExp(`(${escaped.join("|")})`, "gi");
    return safe.replace(regex, "<mark>$1</mark>");
  }

  function buildSnippet(content, terms) {
    if (!content) return "";
    const clean = content.replace(/\s+/g, " ").trim();
    if (!clean) return "";
    const lower = clean.toLowerCase();
    let idx = -1;
    for (const term of terms) {
      const pos = lower.indexOf(term);
      if (pos !== -1 && (idx === -1 || pos < idx)) idx = pos;
    }
    if (idx === -1) return clean.slice(0, 96) + (clean.length > 96 ? "…" : "");
    const start = Math.max(0, idx - 26);
    const end = Math.min(clean.length, start + 104);
    const prefix = start > 0 ? "…" : "";
    const suffix = end < clean.length ? "…" : "";
    return prefix + clean.slice(start, end) + suffix;
  }

  const ICONS = {
    doc: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>',
    nav: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
    sun: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>',
    moon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>',
    system: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg>',
    lang: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>'
  };

  document.addEventListener("DOMContentLoaded", function () {
    const overlay = document.getElementById("ffSpotlight");
    const input = document.getElementById("ffSpotlightInput");
    const body = document.getElementById("ffSpotlightBody");
    const closeBtn = document.getElementById("ffSpotlightClose");

    if (!overlay || !input || !body) return;

    const config = readConfig();
    const i18n = config.i18n || {};
    let searchDocs = null;
    let loadingPromise = null;
    let activeItems = [];
    let selectedIndex = 0;
    let previousFocus = null;

    function flattenSearchData(raw) {
      const list = [];
      if (!raw || typeof raw !== "object") return list;

      Object.entries(raw).forEach(([pageUrl, entry]) => {
        if (!entry || !entry.data) return;
        const sections = Object.entries(entry.data);
        if (sections.length === 0) return;

        const pageTitle = entry.title || pageUrl;
        const combinedBody = sections
          .map(([headingKey, text]) => {
            const parts = headingKey.split("#");
            const headingTitle = parts.length > 1 ? parts.slice(1).join("#") : "";
            return `${headingTitle} ${text || ""}`;
          })
          .join(" ")
          .trim();

        list.push({
          type: "page",
          url: pageUrl,
          title: pageTitle,
          sectionTitle: "",
          content: combinedBody,
          sections: sections.map(([headingKey, text]) => {
            const hashIdx = headingKey.indexOf("#");
            const anchor = hashIdx > 0 ? headingKey.slice(0, hashIdx) : "";
            const heading = hashIdx >= 0 ? headingKey.slice(hashIdx + 1) : headingKey;
            return { anchor, heading, text: text || "" };
          })
        });
      });

      return list;
    }

    function ensureIndexLoaded() {
      if (searchDocs) return Promise.resolve(searchDocs);
      if (loadingPromise) return loadingPromise;
      if (!config.searchDataUrl) {
        searchDocs = [];
        return Promise.resolve(searchDocs);
      }
      loadingPromise = fetch(config.searchDataUrl)
        .then((res) => (res.ok ? res.json() : {}))
        .then((data) => {
          searchDocs = flattenSearchData(data);
          return searchDocs;
        })
        .catch(() => {
          searchDocs = [];
          return searchDocs;
        });
      return loadingPromise;
    }

    function getQuickActions() {
      const isDark = document.documentElement.classList.contains("dark");
      const actions = [];

      if (isDark) {
        actions.push({
          id: "theme-light",
          icon: "sun",
          title: i18n.themeLight || "Switch to Light Mode",
          meta: "Light",
          keywords: "light theme 浅色 亮色 主题 日间",
          run: (ev) => {
            closeSpotlight();
            if (window.ffSwitchTheme) window.ffSwitchTheme("light", ev || document.querySelector(".hextra-theme-toggle"));
          }
        });
      } else {
        actions.push({
          id: "theme-dark",
          icon: "moon",
          title: i18n.themeDark || "Switch to Dark Mode",
          meta: "Dark",
          keywords: "dark theme 深色 暗色 夜间 主题",
          run: (ev) => {
            closeSpotlight();
            if (window.ffSwitchTheme) window.ffSwitchTheme("dark", ev || document.querySelector(".hextra-theme-toggle"));
          }
        });
      }

      actions.push({
        id: "theme-system",
        icon: "system",
        title: i18n.themeSystem || "Follow System Theme",
        meta: "System",
        keywords: "system auto 跟随系统 自动 主题",
        run: (ev) => {
          closeSpotlight();
          if (window.ffSwitchTheme) window.ffSwitchTheme("system", ev || document.querySelector(".hextra-theme-toggle"));
        }
      });

      (config.langLinks || []).forEach((langLink) => {
        actions.push({
          id: `lang-${langLink.lang}`,
          icon: "lang",
          title: `${i18n.switchLang || "Switch language"}: ${langLink.label}`,
          meta: langLink.lang,
          keywords: `language 语言 切换 ${langLink.label} ${langLink.lang} english 中文`,
          url: langLink.url
        });
      });

      return actions;
    }

    function searchItems(query) {
      const trimmed = query.trim();
      const lower = trimmed.toLowerCase();
      const terms = lower.split(/\s+/).filter(Boolean);

      if (!trimmed) {
        const navItems = (config.navItems || []).map((item) => ({
          icon: "nav",
          title: item.title,
          snippet: "",
          meta: item.url,
          url: item.url
        }));
        const actions = getQuickActions();
        return [
          { label: i18n.groupNav || "Quick Navigation", items: navItems },
          { label: i18n.groupActions || "Quick Actions", items: actions }
        ].filter((g) => g.items.length > 0);
      }

      // Score search documents
      const docMatches = [];
      (searchDocs || []).forEach((doc) => {
        const titleLower = doc.title.toLowerCase();
        const bodyLower = doc.content.toLowerCase();
        const allTermsMatch = terms.every((t) => titleLower.includes(t) || bodyLower.includes(t));
        if (!allTermsMatch) return;

        let score = 0;
        let bestSection = null;
        terms.forEach((t) => {
          if (titleLower === t) score += 80;
          else if (titleLower.includes(t)) score += 35;
          if (bodyLower.includes(t)) score += 10;
        });

        // Prefer matching subheading for deep-link jump
        for (const sec of doc.sections) {
          const hLow = sec.heading.toLowerCase();
          const tLow = sec.text.toLowerCase();
          if (terms.some((t) => hLow.includes(t) || tLow.includes(t))) {
            bestSection = sec;
            if (terms.some((t) => hLow.includes(t))) score += 20;
            break;
          }
        }

        const targetUrl =
          bestSection && bestSection.anchor
            ? `${doc.url}#${bestSection.anchor}`
            : doc.url;
        const displayTitle =
          bestSection && bestSection.heading
            ? `${doc.title} — ${bestSection.heading}`
            : doc.title;
        const snippetSource = bestSection && bestSection.text ? bestSection.text : doc.content;

        docMatches.push({
          score,
          icon: "doc",
          titleHtml: highlightTerms(displayTitle, terms),
          snippetHtml: highlightTerms(buildSnippet(snippetSource, terms), terms),
          meta: doc.url,
          url: targetUrl
        });
      });

      docMatches.sort((a, b) => b.score - a.score);

      // Also match quick actions
      const actionMatches = getQuickActions().filter((act) => {
        const hay = `${act.title} ${act.keywords || ""}`.toLowerCase();
        return terms.every((t) => hay.includes(t));
      });

      const groups = [];
      if (docMatches.length > 0) {
        groups.push({
          label: i18n.groupResults || "Search Results",
          items: docMatches.slice(0, 8)
        });
      }
      if (actionMatches.length > 0) {
        groups.push({
          label: i18n.groupActions || "Quick Actions",
          items: actionMatches
        });
      }
      return groups;
    }

    function render(query) {
      const groups = searchItems(query);
      activeItems = [];
      selectedIndex = 0;

      if (groups.length === 0) {
        body.innerHTML = `<div class="ff-spotlight-empty">${escapeHtml(i18n.empty || "No matching results found.")}</div>`;
        return;
      }

      let html = "";
      let flatIdx = 0;

      groups.forEach((group) => {
        html += `<div class="ff-spotlight-group-label">${escapeHtml(group.label)}</div>`;
        html += `<ul class="ff-spotlight-list">`;
        group.items.forEach((item) => {
          const idx = flatIdx++;
          activeItems.push(item);
          const isSelected = idx === 0;
          const titleMarkup = item.titleHtml || escapeHtml(item.title);
          const snippetMarkup = item.snippetHtml || escapeHtml(item.snippet || "");
          const iconSvg = ICONS[item.icon] || ICONS.doc;

          html += `
            <li role="none">
              <button
                type="button"
                role="option"
                class="ff-spotlight-item"
                data-ff-idx="${idx}"
                aria-selected="${isSelected ? "true" : "false"}"
              >
                <span class="ff-spotlight-item-left">
                  <span class="ff-spotlight-item-icon" aria-hidden="true">${iconSvg}</span>
                  <span class="ff-spotlight-item-text">
                    <span class="ff-spotlight-item-title">${titleMarkup}</span>
                    ${snippetMarkup ? `<span class="ff-spotlight-item-snippet">${snippetMarkup}</span>` : ""}
                  </span>
                </span>
                ${item.meta ? `<span class="ff-spotlight-item-meta">${escapeHtml(item.meta)}</span>` : ""}
              </button>
            </li>
          `;
        });
        html += `</ul>`;
      });

      body.innerHTML = html;

      body.querySelectorAll(".ff-spotlight-item").forEach((btn) => {
        btn.addEventListener("mouseenter", () => {
          const idx = parseInt(btn.dataset.ffIdx, 10);
          if (!Number.isNaN(idx)) setSelected(idx, false);
        });
        btn.addEventListener("click", (e) => {
          const idx = parseInt(btn.dataset.ffIdx, 10);
          executeItem(idx, e);
        });
      });
    }

    function setSelected(nextIndex, shouldScroll) {
      if (activeItems.length === 0) return;
      selectedIndex = (nextIndex + activeItems.length) % activeItems.length;
      const buttons = body.querySelectorAll(".ff-spotlight-item");
      buttons.forEach((btn, idx) => {
        const active = idx === selectedIndex;
        btn.setAttribute("aria-selected", active ? "true" : "false");
        if (active && shouldScroll) {
          btn.scrollIntoView({ block: "nearest" });
        }
      });
    }

    function executeItem(index, event) {
      const item = activeItems[index];
      if (!item) return;
      if (typeof item.run === "function") {
        item.run(event);
      } else if (item.url) {
        closeSpotlight();
        window.location.href = item.url;
      }
    }

    function openSpotlight() {
      if (overlay.dataset.open === "true") return;
      previousFocus = document.activeElement;
      overlay.hidden = false;
      requestAnimationFrame(() => {
        overlay.dataset.open = "true";
      });
      document.body.style.overflow = "hidden";
      input.value = "";
      render("");
      input.focus();
      ensureIndexLoaded().then(() => {
        if (overlay.dataset.open === "true" && input.value.trim()) {
          render(input.value);
        }
      });
    }

    function closeSpotlight() {
      if (overlay.dataset.open !== "true") return;
      overlay.dataset.open = "false";
      document.body.style.overflow = "";
      setTimeout(() => {
        if (overlay.dataset.open !== "true") {
          overlay.hidden = true;
        }
      }, 220);
      if (previousFocus && typeof previousFocus.focus === "function") {
        previousFocus.focus();
      }
    }

    // Bind all Spotlight open buttons (Navbar + Homepage Bento + Mobile Sidebar + 404)
    document.querySelectorAll("[data-ff-open-spotlight]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        // Close mobile sidebar drawer if currently open
        const mobileMenuBtn = document.querySelector(".hextra-hamburger-menu");
        if (mobileMenuBtn && mobileMenuBtn.getAttribute("aria-expanded") === "true") {
          mobileMenuBtn.click();
        }
        openSpotlight();
      });
    });

    if (closeBtn) {
      closeBtn.addEventListener("click", closeSpotlight);
    }

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeSpotlight();
    });

    input.addEventListener("input", () => {
      const q = input.value;
      if (!searchDocs && q.trim()) {
        ensureIndexLoaded().then(() => render(input.value));
      } else {
        render(q);
      }
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelected(selectedIndex + 1, true);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelected(selectedIndex - 1, true);
      } else if (e.key === "Home") {
        e.preventDefault();
        setSelected(0, true);
      } else if (e.key === "End") {
        e.preventDefault();
        setSelected(activeItems.length - 1, true);
      } else if (e.key === "Enter") {
        e.preventDefault();
        executeItem(selectedIndex, e);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeSpotlight();
      }
    });

    // Global capture-phase shortcut (takes priority over Hextra's inline flexsearch listener)
    const INPUT_TAGS = ["INPUT", "SELECT", "TEXTAREA"];
    document.addEventListener(
      "keydown",
      function (e) {
        const isCmdK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k";
        if (isCmdK) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (overlay.dataset.open === "true") closeSpotlight();
          else openSpotlight();
          return;
        }

        if (overlay.dataset.open === "true") {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopImmediatePropagation();
            closeSpotlight();
          }
          return;
        }

        const active = document.activeElement;
        const tag = active && active.tagName;
        if (
          e.key === "/" &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          (!tag || !INPUT_TAGS.includes(tag)) &&
          !(active && active.isContentEditable)
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
          openSpotlight();
        }
      },
      true
    );

    window.ffOpenSpotlight = openSpotlight;
  });
})();
