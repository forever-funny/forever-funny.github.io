// Light / Dark theme toggle with smooth radial View Transition ripple
(function () {
  const defaultTheme = '{{ site.Params.theme.default | default `system` }}';
  const themes = ["light", "dark"];

  const themeToggleButtons = document.querySelectorAll(".hextra-theme-toggle");
  const themeToggleOptions = document.querySelectorAll(".hextra-theme-toggle-options button[role=menuitemradio]");

  function resolveTheme(theme) {
    if (theme === "light" || theme === "dark") return theme;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function applyThemeUI(theme) {
    const normalized = themes.includes(theme) ? theme : "system";

    themeToggleButtons.forEach((btn) => {
      if (btn.parentElement) btn.parentElement.dataset.theme = normalized;
    });
    themeToggleOptions.forEach((option) => {
      option.setAttribute("aria-checked", option.dataset.item === normalized ? "true" : "false");
    });

    localStorage.setItem("color-theme", normalized);
  }

  function closeThemeMenus() {
    themeToggleButtons.forEach((toggler) => {
      toggler.dataset.state = "closed";
      toggler.setAttribute("aria-expanded", "false");
      if (toggler.nextElementSibling) {
        toggler.nextElementSibling.classList.add("hx:hidden");
      }
    });
  }

  function getOriginPoint(origin) {
    if (origin && typeof origin.clientX === "number" && typeof origin.clientY === "number" && (origin.clientX > 0 || origin.clientY > 0)) {
      return { x: origin.clientX, y: origin.clientY };
    }
    const targetEl = (origin && origin.currentTarget) || (origin instanceof Element ? origin : null) || document.querySelector(".hextra-theme-toggle");
    if (targetEl && typeof targetEl.getBoundingClientRect === "function") {
      const rect = targetEl.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      }
    }
    return { x: window.innerWidth / 2, y: 0 };
  }

  function switchTheme(theme, origin) {
    const normalized = themes.includes(theme) ? theme : "system";
    const nextResolved = resolveTheme(normalized);
    const currentResolved = document.documentElement.classList.contains("dark") ? "dark" : "light";
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const commit = () => {
      setTheme(normalized);
      applyThemeUI(normalized);
    };

    if (
      !origin ||
      nextResolved === currentResolved ||
      prefersReducedMotion ||
      typeof document.startViewTransition !== "function"
    ) {
      commit();
      return;
    }

    const { x, y } = getOriginPoint(origin);
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const root = document.documentElement;
    root.classList.add("ff-theme-transitioning");

    const transition = document.startViewTransition(commit);

    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`
            ]
          },
          {
            duration: 460,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            pseudoElement: "::view-transition-new(root)"
          }
        );
      })
      .catch(() => {});

    transition.finished.finally(() => {
      root.classList.remove("ff-theme-transitioning");
    });
  }

  // Expose helper for Spotlight Command Palette and other custom triggers
  window.ffSwitchTheme = switchTheme;

  const colorTheme = "color-theme" in localStorage ? localStorage.getItem("color-theme") : defaultTheme;
  switchTheme(colorTheme);

  themeToggleOptions.forEach((option) => {
    option.addEventListener("click", function (e) {
      e.preventDefault();
      closeThemeMenus();
      switchTheme(option.dataset.item, e);
    });
  });

  themeToggleButtons.forEach((toggler) => {
    toggler.addEventListener("click", function (e) {
      e.preventDefault();

      toggler.dataset.state = toggler.dataset.state === "open" ? "closed" : "open";
      toggleMenu(toggler);
      const isOpen = toggler.dataset.state === "open";
      toggler.setAttribute("aria-expanded", isOpen ? "true" : "false");

      if (isOpen && toggler.nextElementSibling) {
        const firstItem = toggler.nextElementSibling.querySelector("button[role=menuitemradio]");
        if (firstItem) firstItem.focus();
      }
    });
  });

  window.addEventListener("resize", () => themeToggleButtons.forEach(resizeMenu));

  document.addEventListener("click", (e) => {
    if (e.target.closest(".hextra-theme-toggle") === null) {
      closeThemeMenus();
    }
  });

  document.querySelectorAll(".hextra-theme-toggle-options[role=menu]").forEach(function (menu) {
    menu.addEventListener("keydown", function (e) {
      const items = Array.from(menu.querySelectorAll("button[role=menuitemradio]"));
      const currentIndex = items.indexOf(document.activeElement);
      let newIndex;

      switch (e.key) {
        case "ArrowDown":
          e.preventDefault();
          newIndex = (currentIndex + 1) % items.length;
          items[newIndex].focus();
          break;
        case "ArrowUp":
          e.preventDefault();
          newIndex = (currentIndex - 1 + items.length) % items.length;
          items[newIndex].focus();
          break;
        case "Home":
          e.preventDefault();
          items[0].focus();
          break;
        case "End":
          e.preventDefault();
          items[items.length - 1].focus();
          break;
        case "Escape":
          e.preventDefault();
          const toggler = menu.previousElementSibling;
          if (toggler) {
            toggler.dataset.state = "closed";
            toggler.setAttribute("aria-expanded", "false");
            menu.classList.add("hx:hidden");
            toggler.focus();
          }
          break;
      }
    });
  });

  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (localStorage.getItem("color-theme") === "system") {
      setTheme("system");
    }
  });
})();
