// Interactive Year-by-Year Personal Timeline Controller
(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const root = document.querySelector("[data-ff-timeline]");
    if (!root) return;

    const yearButtons = Array.from(root.querySelectorAll("[data-ff-year-btn]"));
    const yearPanels = Array.from(root.querySelectorAll("[data-ff-year-panel]"));
    const prevBtn = root.querySelector("[data-ff-year-prev]");
    const nextBtn = root.querySelector("[data-ff-year-next]");
    const allBtn = root.querySelector("[data-ff-year-all]");

    if (!yearButtons.length || !yearPanels.length) return;

    const years = yearButtons.map((btn) => btn.dataset.ffYearBtn);
    let activeYear = years[0];
    let showAll = false;

    function updateStepButtons() {
      if (!prevBtn || !nextBtn) return;
      if (showAll) {
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        return;
      }
      const idx = years.indexOf(activeYear);
      prevBtn.disabled = idx <= 0;
      nextBtn.disabled = idx >= years.length - 1;
    }

    function syncUI(scrollTabIntoView, updateHash) {
      if (allBtn) {
        allBtn.setAttribute("aria-pressed", showAll ? "true" : "false");
      }

      yearButtons.forEach((btn) => {
        const isCurrent = !showAll && btn.dataset.ffYearBtn === activeYear;
        btn.dataset.active = isCurrent ? "true" : "false";
        btn.setAttribute("aria-selected", isCurrent ? "true" : "false");
        if (isCurrent && scrollTabIntoView) {
          btn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
        }
      });

      yearPanels.forEach((panel) => {
        const shouldShow = showAll || panel.dataset.ffYearPanel === activeYear;
        panel.hidden = !shouldShow;
        panel.dataset.active = shouldShow ? "true" : "false";
      });

      updateStepButtons();

      if (updateHash && window.history && typeof window.history.replaceState === "function") {
        const nextHash = showAll ? "#all" : `#y-${activeYear}`;
        if (window.location.hash !== nextHash) {
          window.history.replaceState(null, "", nextHash);
        }
      }
    }

    function selectYear(year, opts) {
      if (!years.includes(year)) return;
      showAll = false;
      activeYear = year;
      syncUI(Boolean(opts && opts.scrollTab), Boolean(opts && opts.updateHash));
    }

    yearButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        selectYear(btn.dataset.ffYearBtn, { scrollTab: true, updateHash: true });
      });

      btn.addEventListener("keydown", (e) => {
        const idx = years.indexOf(btn.dataset.ffYearBtn);
        if (e.key === "ArrowRight" && idx < years.length - 1) {
          e.preventDefault();
          selectYear(years[idx + 1], { scrollTab: true, updateHash: true });
          yearButtons[idx + 1].focus();
        } else if (e.key === "ArrowLeft" && idx > 0) {
          e.preventDefault();
          selectYear(years[idx - 1], { scrollTab: true, updateHash: true });
          yearButtons[idx - 1].focus();
        }
      });
    });

    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        const idx = years.indexOf(activeYear);
        if (idx > 0) selectYear(years[idx - 1], { scrollTab: true, updateHash: true });
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        const idx = years.indexOf(activeYear);
        if (idx < years.length - 1) selectYear(years[idx + 1], { scrollTab: true, updateHash: true });
      });
    }

    if (allBtn) {
      allBtn.addEventListener("click", () => {
        showAll = !showAll;
        syncUI(false, true);
      });
    }

    // Honor initial hash (e.g. /timeline/#y-2025 or /timeline/#all)
    function applyHash() {
      const hash = (window.location.hash || "").trim();
      if (hash === "#all") {
        showAll = true;
        syncUI(false, false);
      } else if (hash.startsWith("#y-")) {
        const targetYear = hash.slice(3);
        if (years.includes(targetYear)) {
          selectYear(targetYear, { scrollTab: true, updateHash: false });
          return;
        }
      }
      syncUI(false, false);
    }

    window.addEventListener("hashchange", applyHash);
    applyHash();
  });
})();
