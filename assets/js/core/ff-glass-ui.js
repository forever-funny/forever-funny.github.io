// Apple Liquid Glass UI & Motion Engine (Navbar Pill, Specular Tilt, Reveal, Progress, TOC Rail)
(function () {
  function getSiteConfig() {
    const el = document.getElementById("ff-site-config");
    if (!el) return {};
    try {
      return JSON.parse(el.textContent || "{}");
    } catch {
      return {};
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    const config = getSiteConfig();
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    if (config.isReading) {
      document.body.dataset.ffReading = "true";
    }
    if (config.sectionKind) {
      document.body.dataset.ffSection = config.sectionKind;
    }

    // 0. Portal global fixed overlays out of <footer> directly onto <body>
    ["ffAmbientBackdrop", "ffReadingProgress", "ffFabTop", "ffSpotlight"].forEach((id) => {
      const node = document.getElementById(id);
      if (node && node.parentElement !== document.body) {
        if (id === "ffAmbientBackdrop") {
          document.body.insertBefore(node, document.body.firstChild);
        } else {
          document.body.appendChild(node);
        }
      }
    });

    // 1. Auto-sync copyright year on client (so static GitHub Pages stays current across new years)
    const currentYear = String(new Date().getFullYear());
    document.querySelectorAll("[data-ff-year]").forEach((el) => {
      if (el.textContent !== currentYear) {
        el.textContent = currentYear;
      }
    });

    // 2. Platform-aware shortcut keycap (⌘K on Apple devices, Ctrl K elsewhere)
    const isApple = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
    if (isApple) {
      document.querySelectorAll("[data-ff-kbd]").forEach((el) => {
        el.textContent = "⌘K";
      });
    }

    // 2. Floating Glass Capsule Navbar: scroll compaction + fluid sliding pill indicator
    const navWrapper = document.getElementById("ffNavWrapper");
    const navLinksWrap = document.getElementById("ffNavLinks");
    const navIndicator = document.getElementById("ffNavIndicator");

    if (navLinksWrap && navIndicator) {
      const navLinks = Array.from(navLinksWrap.querySelectorAll(".ff-nav-link"));
      const activeLink = navLinks.find((a) => a.dataset.active === "true") || null;

      function setPillTarget(target) {
        navLinks.forEach((link) => {
          link.dataset.pillTarget = link === target ? "true" : "false";
        });
      }

      function moveIndicator(target, immediate) {
        if (!target || navLinksWrap.offsetParent === null) {
          navIndicator.style.opacity = "0";
          setPillTarget(null);
          return;
        }
        const wrapRect = navLinksWrap.getBoundingClientRect();
        const itemRect = target.getBoundingClientRect();
        const x = itemRect.left - wrapRect.left;
        const w = itemRect.width;
        const tone = target.dataset.navTone || "home";

        navIndicator.dataset.tone = tone;
        setPillTarget(target);

        if (immediate) {
          const prevTransition = navIndicator.style.transition;
          navIndicator.style.transition = "none";
          navIndicator.style.width = `${w}px`;
          navIndicator.style.transform = `translate3d(${x}px, 0, 0)`;
          navIndicator.style.opacity = "1";
          void navIndicator.offsetWidth;
          navIndicator.style.transition = prevTransition;
        } else {
          navIndicator.style.width = `${w}px`;
          navIndicator.style.transform = `translate3d(${x}px, 0, 0)`;
          navIndicator.style.opacity = "1";
        }
      }

      if (activeLink) {
        requestAnimationFrame(() => {
          moveIndicator(activeLink, true);
          navLinksWrap.dataset.pillReady = "true";
        });
      } else {
        navLinksWrap.dataset.pillReady = "true";
      }

      navLinks.forEach((link) => {
        link.addEventListener("mouseenter", () => moveIndicator(link, false));
        link.addEventListener("focus", () => moveIndicator(link, false));
      });

      navLinksWrap.addEventListener("mouseleave", () => {
        if (activeLink) {
          moveIndicator(activeLink, false);
        } else {
          navIndicator.style.opacity = "0";
          setPillTarget(null);
        }
      });

      window.addEventListener("resize", () => {
        if (activeLink) moveIndicator(activeLink, true);
      });
    }

    // 3. Scroll-driven Navbar Compaction, Reading Progress Glass Hairline & Scroll-to-Top FAB
    const progressWrap = document.getElementById("ffReadingProgress");
    const progressFill = document.getElementById("ffReadingProgressFill");
    const fabTop = document.getElementById("ffFabTop");
    let scrollTicking = false;

    function updateScrollUI() {
      scrollTicking = false;
      const scrollY = window.scrollY || window.pageYOffset || 0;

      if (navWrapper) {
        navWrapper.dataset.scrolled = scrollY > 24 ? "true" : "false";
      }

      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (progressWrap && progressFill) {
        const showProgress = config.isReading && docHeight > 180;
        progressWrap.dataset.visible = showProgress && scrollY > 40 ? "true" : "false";
        if (showProgress) {
          const pct = Math.min(100, Math.max(0, (scrollY / docHeight) * 100));
          progressFill.style.width = `${pct.toFixed(2)}%`;
        }
      }

      if (fabTop) {
        fabTop.dataset.visible = scrollY > 360 ? "true" : "false";
      }
    }

    window.addEventListener(
      "scroll",
      () => {
        if (!scrollTicking) {
          scrollTicking = true;
          requestAnimationFrame(updateScrollUI);
        }
      },
      { passive: true }
    );
    updateScrollUI();

    if (fabTop) {
      fabTop.addEventListener("click", () => {
        window.scrollTo({
          top: 0,
          behavior: reducedMotion ? "auto" : "smooth"
        });
      });
    }

    // 4. Liquid Glass Specular Pointer Reflection & Restrained 3D Micro-Tilt (<= 2.2deg)
    if (finePointer && !reducedMotion) {
      const glassCards = document.querySelectorAll(
        ".ff-glass-card, .hextra-feature-card, .hextra-card"
      );

      glassCards.forEach((card) => {
        let rafId = 0;
        let lastEvent = null;

        function applyGlassPointer() {
          rafId = 0;
          if (!lastEvent) return;
          const rect = card.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return;

          const relX = lastEvent.clientX - rect.left;
          const relY = lastEvent.clientY - rect.top;
          card.style.setProperty("--mx", `${relX.toFixed(1)}px`);
          card.style.setProperty("--my", `${relY.toFixed(1)}px`);

          // Very restrained physical tilt (max 2.0deg) for tactile Apple glass depth
          const normX = (relX / rect.width) * 2 - 1;
          const normY = (relY / rect.height) * 2 - 1;
          const rotY = normX * 2.0;
          const rotX = -normY * 2.0;

          card.style.transform = `perspective(960px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translate3d(0, -2px, 0)`;
        }

        card.addEventListener("pointermove", (e) => {
          lastEvent = e;
          if (!rafId) rafId = requestAnimationFrame(applyGlassPointer);
        });

        card.addEventListener("pointerleave", () => {
          lastEvent = null;
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
          }
          card.style.transform = "";
        });
      });
    }

    // 5. Collapse empty TOC rail if present (for standalone pages or articles without headings)
    const tocNav = document.querySelector(".hextra-toc");
    if (tocNav && !tocNav.querySelector("ul a")) {
      tocNav.dataset.ffEmpty = "true";
      tocNav.style.display = "none";
      const singleLayout = tocNav.closest(".ff-single-layout");
      if (singleLayout) {
        singleLayout.dataset.tocEmpty = "true";
      }
    }
  });
})();
