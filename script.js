(function () {
  const header = document.querySelector(".site-header");
  const nav = document.getElementById("site-nav");
  const toggle = document.querySelector(".nav-toggle");
  const navLinks = Array.from(document.querySelectorAll(".site-nav a"));
  const sections = ["research", "toolkit", "methodology", "notebook", "connect"]
    .map(function (id) {
      return document.getElementById(id);
    })
    .filter(Boolean);

  function closeMenu() {
    if (!nav || !toggle) return;
    nav.classList.remove("is-open");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open menu");
  }

  function openMenu() {
    if (!nav || !toggle) return;
    nav.classList.add("is-open");
    toggle.setAttribute("aria-expanded", "true");
    toggle.setAttribute("aria-label", "Close menu");
  }

  if (toggle && nav) {
    toggle.addEventListener("click", function () {
      const expanded = toggle.getAttribute("aria-expanded") === "true";
      if (expanded) {
        closeMenu();
      } else {
        openMenu();
      }
    });

    navLinks.forEach(function (link) {
      link.addEventListener("click", closeMenu);
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        closeMenu();
      }
    });

    document.addEventListener("click", function (event) {
      if (!header.contains(event.target)) {
        closeMenu();
      }
    });
  }

  function updateCurrentNav() {
    const offset = (header ? header.offsetHeight : 0) + 80;
    const nearBottom =
      window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8;
    let currentId = "";
    sections.forEach(function (section) {
      if (section.getBoundingClientRect().top - offset <= 0) {
        currentId = section.id;
      }
    });
    if (nearBottom && sections.length) {
      currentId = sections[sections.length - 1].id;
    }
    navLinks.forEach(function (link) {
      const match = link.getAttribute("href") === "#" + currentId;
      link.classList.toggle("is-current", match);
    });
  }

  window.addEventListener("scroll", updateCurrentNav, { passive: true });
  window.addEventListener("resize", function () {
    if (window.innerWidth > 820) {
      closeMenu();
    }
    updateCurrentNav();
  });
  updateCurrentNav();

  const filterButtons = Array.from(document.querySelectorAll(".filter-btn"));
  const toolkitCards = Array.from(document.querySelectorAll(".toolkit-card"));
  const emptyState = document.getElementById("filter-empty");

  function applyFilter(filter) {
    let visibleCount = 0;
    toolkitCards.forEach(function (card) {
      const show = filter === "all" || card.getAttribute("data-category") === filter;
      card.classList.toggle("is-hidden", !show);
      if (show) visibleCount += 1;
    });
    filterButtons.forEach(function (button) {
      const active = button.getAttribute("data-filter") === filter;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const grid = document.getElementById("toolkit-grid");
    if (grid) {
      grid.classList.toggle("is-filtered", filter !== "all");
    }
    if (emptyState) {
      emptyState.hidden = visibleCount !== 0;
    }
  }

  filterButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      applyFilter(button.getAttribute("data-filter"));
    });
  });

  const steps = [
    {
      kicker: "Step 01",
      title: "Primary & Official Data First",
      copy: "Start with primary and official sources: central bank statements, statistical releases, regulatory filings, and original datasets. Secondary commentary is used only after the underlying record has been checked."
    },
    {
      kicker: "Step 02",
      title: "Historical Context",
      copy: "Place the current print or policy decision in a longer series. Cycles, prior regimes, and earlier market reactions help separate a genuine break from ordinary noise."
    },
    {
      kicker: "Step 03",
      title: "Quantitative Analysis",
      copy: "Test the narrative with data. Use Python and SQL to clean series, compare relationships, and measure whether the observed move is statistically and economically meaningful."
    },
    {
      kicker: "Step 04",
      title: "Scenario Modeling (Bull / Base / Bear)",
      copy: "Write the view as scenarios rather than a single forecast. Bull, base, and bear cases make the key assumptions explicit and show how the conclusion changes if those assumptions fail."
    },
    {
      kicker: "Step 05",
      title: "Risk & Downside Assessment",
      copy: "Identify what can go wrong, how large the downside could be, and which indicators would invalidate the working view. Risk is assessed before any conclusion is treated as durable."
    },
    {
      kicker: "Step 06",
      title: "Independent Self-Critique",
      copy: "Challenge the finished note. Look for missing sources, weak causal claims, and confirmation bias, then revise or withhold the conclusion if the evidence does not hold."
    }
  ];

  const stepButtons = Array.from(document.querySelectorAll(".method-step"));
  const stepPanel = document.getElementById("step-panel");
  const stepKicker = document.getElementById("step-kicker");
  const stepTitle = document.getElementById("step-title");
  const stepCopy = document.getElementById("step-copy");
  const stepProgress = document.getElementById("step-progress");
  const prevButton = document.getElementById("step-prev");
  const nextButton = document.getElementById("step-next");
  let currentStep = 1;

  function renderStep(stepNumber, options) {
    const shouldScroll = options && options.scrollPanel;
    const index = Math.min(Math.max(stepNumber, 1), steps.length);
    const step = steps[index - 1];
    currentStep = index;

    stepButtons.forEach(function (button) {
      const active = Number(button.getAttribute("data-step")) === index;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
      button.tabIndex = active ? 0 : -1;
    });

    if (stepPanel) {
      stepPanel.setAttribute("aria-labelledby", "step-tab-" + index);
    }
    if (stepKicker) stepKicker.textContent = step.kicker;
    if (stepTitle) stepTitle.textContent = step.title;
    if (stepCopy) stepCopy.textContent = step.copy;
    if (stepProgress) stepProgress.style.width = (index / steps.length) * 100 + "%";
    if (prevButton) prevButton.disabled = index === 1;
    if (nextButton) nextButton.disabled = index === steps.length;
    if (shouldScroll && stepPanel && window.innerWidth <= 980) {
      stepPanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  stepButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      renderStep(Number(button.getAttribute("data-step")), { scrollPanel: true });
    });

    button.addEventListener("keydown", function (event) {
      const currentIndex = stepButtons.indexOf(button);
      let nextIndex = currentIndex;
      if (event.key === "ArrowDown" || event.key === "ArrowRight") {
        nextIndex = (currentIndex + 1) % stepButtons.length;
      } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
        nextIndex = (currentIndex - 1 + stepButtons.length) % stepButtons.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = stepButtons.length - 1;
      } else {
        return;
      }
      event.preventDefault();
      stepButtons[nextIndex].focus();
      renderStep(Number(stepButtons[nextIndex].getAttribute("data-step")), { scrollPanel: true });
    });
  });

  if (prevButton) {
    prevButton.addEventListener("click", function () {
      renderStep(currentStep - 1, { scrollPanel: true });
    });
  }

  if (nextButton) {
    nextButton.addEventListener("click", function () {
      renderStep(currentStep + 1, { scrollPanel: true });
    });
  }

  renderStep(1);
})();
