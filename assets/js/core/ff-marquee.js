// Homepage Dual-Row Opposite-Direction Infinite Marquee & Spotlight Focus Engine
// - Guarantees gap-free seamless looping across any viewport width (even ultra-wide 4K)
// - Constant gentle pixel velocity regardless of total article count
// - Spotlight focus hover: pause interacted row, lift + 3D tilt + glass specular + soften siblings
// - Pointerdown module-colored micro-ripple with zero-delay native navigation
(function () {
  document.addEventListener("DOMContentLoaded", function () {
    const showcase = document.querySelector("[data-ff-marquee]");
    if (!showcase) return;

    const rows = Array.from(showcase.querySelectorAll("[data-ff-mq-row]"));
    const filterButtons = Array.from(showcase.querySelectorAll("[data-ff-mq-filter]"));
    if (!rows.length) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    // Extract clean master card prototypes from Row 1 SSR output
    const firstGroup = rows[0].querySelector("[data-ff-mq-group]");
    if (!firstGroup) return;
    const masterCards = Array.from(firstGroup.children).map((el) => el.cloneNode(true));
    if (!masterCards.length) return;

    let activeFilter = "all";

    function rotateList(list, offset) {
      if (list.length <= 1) return list.slice();
      const k = ((offset % list.length) + list.length) % list.length;
      return list.slice(k).concat(list.slice(0, k));
    }

    function bindCardInteractions(row, card) {
      // Spotlight focus tracking on row
      card.addEventListener("pointerenter", () => {
        row.querySelectorAll(".ff-marquee-card.is-hovered").forEach((c) => {
          if (c !== card) c.classList.remove("is-hovered");
        });
        card.classList.add("is-hovered");
        row.classList.add("is-spotlight");
      });

      card.addEventListener("pointerleave", () => {
        card.classList.remove("is-hovered");
        card.style.transform = "";
        // Clear spotlight only if pointer is no longer over any card in this row
        requestAnimationFrame(() => {
          if (!row.querySelector(".ff-marquee-card.is-hovered, .ff-marquee-card:hover")) {
            row.classList.remove("is-spotlight");
          }
        });
      });

      // Pointerdown module-colored click ripple (instant visual feedback, zero nav delay)
      card.addEventListener("pointerdown", (e) => {
        if (reducedMotion || e.button !== 0) return;
        const rect = card.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const ripple = document.createElement("span");
        ripple.className = "ff-card-ripple";
        const size = Math.max(rect.width, rect.height) * 0.55;
        ripple.style.width = `${size}px`;
        ripple.style.height = `${size}px`;
        ripple.style.left = `${x}px`;
        ripple.style.top = `${y}px`;
        card.appendChild(ripple);
        setTimeout(() => ripple.remove(), 540);
      });

      // Specular glass highlight + subtle 3D tilt
      if (finePointer && !reducedMotion) {
        let rafId = 0;
        let lastEv = null;

        function paintTilt() {
          rafId = 0;
          if (!lastEv) return;
          const rect = card.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          const relX = lastEv.clientX - rect.left;
          const relY = lastEv.clientY - rect.top;
          card.style.setProperty("--mx", `${relX.toFixed(1)}px`);
          card.style.setProperty("--my", `${relY.toFixed(1)}px`);

          const normX = (relX / rect.width) * 2 - 1;
          const normY = (relY / rect.height) * 2 - 1;
          const rotY = normX * 3.2;
          const rotX = -normY * 3.2;

          card.style.transform = `perspective(920px) translate3d(0, -6px, 0) scale(1.04) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
        }

        card.addEventListener("pointermove", (e) => {
          lastEv = e;
          if (!rafId) rafId = requestAnimationFrame(paintTilt);
        });

        card.addEventListener("pointerleave", () => {
          lastEv = null;
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
          card.style.transform = "";
        });
      }
    }

    function buildRow(row, sourceCards, rowIndex) {
      const track = row.querySelector("[data-ff-mq-track]");
      if (!track) return;

      row.classList.remove("is-spotlight");

      const ordered =
        rowIndex === 0
          ? sourceCards.slice()
          : rotateList(sourceCards, Math.max(1, Math.ceil(sourceCards.length / 2)));

      // Determine how many repetitions are needed so one group spans beyond the widest screen
      const viewportW = Math.max(window.innerWidth || 1440, 1280);
      const minGroupWidth = Math.max(viewportW + 380, 1760);
      const approxCardWidth = 356; // ~21rem card + gap
      const repeats = reducedMotion
        ? 1
        : Math.max(1, Math.ceil(minGroupWidth / (ordered.length * approxCardWidth)));

      const groupA = document.createElement("div");
      groupA.className = "ff-marquee-group";
      groupA.dataset.ffMqGroup = "";

      for (let r = 0; r < repeats; r++) {
        ordered.forEach((proto) => {
          const clone = proto.cloneNode(true);
          if (r > 0) {
            clone.setAttribute("tabindex", "-1");
          }
          bindCardInteractions(row, clone);
          groupA.appendChild(clone);
        });
      }

      track.innerHTML = "";
      track.appendChild(groupA);

      if (!reducedMotion) {
        const groupB = groupA.cloneNode(true);
        groupB.setAttribute("aria-hidden", "true");
        groupB.querySelectorAll("a").forEach((a) => {
          a.setAttribute("tabindex", "-1");
          bindCardInteractions(row, a);
        });
        track.appendChild(groupB);

        // Compute constant gentle velocity (~36px/s on row 1, ~31px/s on row 2 for organic depth)
        requestAnimationFrame(() => {
          const measuredWidth = groupA.getBoundingClientRect().width;
          if (measuredWidth > 0) {
            const pxPerSec = rowIndex === 0 ? 36 : 31;
            const duration = Math.max(18, measuredWidth / pxPerSec);
            track.style.setProperty("--ff-mq-duration", `${duration.toFixed(1)}s`);
          }
        });
      }
    }

    function renderFilter(filterKey) {
      activeFilter = filterKey;
      const filtered =
        filterKey === "all"
          ? masterCards
          : masterCards.filter((card) => card.dataset.ffCardKind === filterKey);

      const effectiveCards = filtered.length ? filtered : masterCards;

      rows.forEach((row, idx) => {
        buildRow(row, effectiveCards, idx);
      });

      filterButtons.forEach((btn) => {
        const isCurrent = btn.dataset.ffMqFilter === filterKey;
        btn.dataset.active = isCurrent ? "true" : "false";
        btn.setAttribute("aria-selected", isCurrent ? "true" : "false");
      });
    }

    filterButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextFilter = btn.dataset.ffMqFilter || "all";
        if (nextFilter === activeFilter) return;
        renderFilter(nextFilter);
      });
    });

    rows.forEach((row) => {
      row.addEventListener("mouseleave", () => {
        row.classList.remove("is-spotlight");
        row.querySelectorAll(".ff-marquee-card.is-hovered").forEach((c) => {
          c.classList.remove("is-hovered");
          c.style.transform = "";
        });
      });
    });

    // Initial seamless build
    renderFilter("all");

    // Re-measure on large viewport resizes (debounced)
    let resizeTimer = 0;
    let lastBucket = Math.floor((window.innerWidth || 1280) / 360);
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const nextBucket = Math.floor((window.innerWidth || 1280) / 360);
        if (nextBucket !== lastBucket) {
          lastBucket = nextBucket;
          renderFilter(activeFilter);
        }
      }, 220);
    });
  });
})();
