(function () {
  const GITHUB_USER = "shubhamshrimankar7-alt";
  const REPO_CACHE_KEY = "ss-github-repos-v1";
  const REPO_CACHE_TTL = 30 * 60 * 1000;

  const header = document.querySelector(".site-header");
  const nav = document.getElementById("site-nav");
  const toggle = document.querySelector(".nav-toggle");
  const navLinks = Array.from(document.querySelectorAll(".site-nav a"));
  const sections = ["focus", "projects", "about", "skills", "repos", "contact"]
    .map(function (id) {
      return document.getElementById(id);
    })
    .filter(Boolean);

  const projectGrid = document.getElementById("project-grid");
  const repoGrid = document.getElementById("repo-grid");
  const reposNote = document.getElementById("repos-note");
  const caseStudy = document.getElementById("case-study");
  const caseBody = document.getElementById("case-body");
  const casePanel = document.querySelector(".case-panel");

  let projects = [];
  let lastFocus = null;
  let projectFilter = "all";
  const PAGE_TITLE = "Shubham Shrimankar — Data Analyst · Business, Financial & Geopolitical Analysis";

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
      if (expanded) closeMenu();
      else openMenu();
    });
    navLinks.forEach(function (link) {
      link.addEventListener("click", closeMenu);
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        closeMenu();
        closeCaseStudy();
      }
    });
    document.addEventListener("click", function (event) {
      if (header && !header.contains(event.target)) closeMenu();
    });
  }

  function updateCurrentNav() {
    const offset = (header ? header.offsetHeight : 0) + 80;
    const nearBottom =
      window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 8;
    let currentId = "";
    sections.forEach(function (section) {
      if (section.getBoundingClientRect().top - offset <= 0) currentId = section.id;
    });
    if (nearBottom && sections.length) currentId = sections[sections.length - 1].id;
    navLinks.forEach(function (link) {
      link.classList.toggle("is-current", link.getAttribute("href") === "#" + currentId);
    });
  }

  window.addEventListener("scroll", updateCurrentNav, { passive: true });
  window.addEventListener("resize", function () {
    if (window.innerWidth > 820) closeMenu();
    updateCurrentNav();
  });
  updateCurrentNav();

  function observeReveals(root) {
    const nodes = Array.from((root || document).querySelectorAll(".reveal"));
    if (!("IntersectionObserver" in window)) {
      nodes.forEach(function (node) {
        node.classList.add("is-visible");
      });
      return;
    }
    const observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" }
    );
    nodes.forEach(function (node) {
      observer.observe(node);
    });
  }

  observeReveals(document);

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatDate(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return escapeHtml(value);
    return date.toLocaleDateString("en-US", { year: "numeric", month: "short" });
  }

  function normalizeCategory(value) {
    return String(value || "")
      .trim()
      .toLowerCase();
  }

  function projectMatchesFilter(project, filter) {
    if (normalizeCategory(project.category) === normalizeCategory(filter)) return true;
    return (project.tags || []).some(function (tag) {
      return normalizeCategory(tag) === normalizeCategory(filter);
    });
  }

  function updateFilterTabs() {
    const buttons = Array.from(document.querySelectorAll(".project-filters .filter-btn"));
    buttons.forEach(function (button) {
      const filter = button.getAttribute("data-filter");
      if (filter === "all") {
        button.hidden = false;
        return;
      }
      const hasProjects = projects.some(function (project) {
        return projectMatchesFilter(project, filter);
      });
      button.hidden = !hasProjects;
    });
    if (
      projectFilter !== "all" &&
      !projects.some(function (project) {
        return projectMatchesFilter(project, projectFilter);
      })
    ) {
      projectFilter = "all";
    }
  }

  function applyProjectFilter(filter) {
    projectFilter = filter || "all";
    updateFilterTabs();
    const buttons = Array.from(document.querySelectorAll(".project-filters .filter-btn"));
    buttons.forEach(function (button) {
      const active = button.getAttribute("data-filter") === projectFilter;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    const visible =
      projectFilter === "all"
        ? projects
        : projects.filter(function (project) {
            return projectMatchesFilter(project, projectFilter);
          });
    renderProjects(visible, projectFilter);
  }

  function renderProjects(list, filter) {
    if (!projectGrid) return;
    if (!list.length) {
      const labels = {
        Business: "Business Analysis",
        Financial: "Financial Research",
        Geopolitical: "Geopolitical Analysis"
      };
      const label =
        filter && filter !== "all"
          ? "No " + (labels[filter] || filter) + " projects are listed yet."
          : "No projects are listed yet.";
      projectGrid.innerHTML = "<p class='muted'>" + escapeHtml(label) + "</p>";
      return;
    }
    projectGrid.innerHTML = list
      .map(function (project) {
        const featured = project.featured ? " is-featured" : "";
        const tags = (project.tech || [])
          .map(function (item) {
            return "<li>" + escapeHtml(item) + "</li>";
          })
          .join("");
        const live = project.liveUrl
          ? '<a class="btn btn-primary" href="' +
            escapeHtml(project.liveUrl) +
            '" rel="noopener noreferrer" target="_blank">Open live app</a>'
          : "";
        const caseHref = project.pageUrl ? project.pageUrl : "#/projects/" + project.id;
        return (
          '<article class="project-card reveal' +
          featured +
          '">' +
          '<a class="project-media" href="' +
          escapeHtml(caseHref) +
          '">' +
          '<img src="' +
          escapeHtml(project.image) +
          '" alt="' +
          escapeHtml(project.title) +
          ' preview" width="1440" height="860">' +
          "</a>" +
          '<div class="project-body">' +
          '<div class="project-meta">' +
          '<span class="status-pill">' +
          escapeHtml(project.status || "Project") +
          "</span>" +
          (project.category
            ? '<span class="project-date">' + escapeHtml(project.category) + "</span>"
            : "") +
          '<span class="project-date">' +
          formatDate(project.date) +
          "</span>" +
          "</div>" +
          "<h3>" +
          escapeHtml(project.title) +
          "</h3>" +
          "<p>" +
          escapeHtml(project.tagline || project.description) +
          "</p>" +
          '<ul class="tag-list">' +
          tags +
          "</ul>" +
          '<div class="project-actions">' +
          '<a class="btn btn-ghost" href="' +
          escapeHtml(caseHref) +
          '">Read case study</a>' +
          live +
          "</div></div></article>"
        );
      })
      .join("");
    observeReveals(projectGrid);
  }

  function renderCaseStudy(project) {
    if (!caseBody || !project) return;
    const features = (project.features || [])
      .map(function (item) {
        return "<li>" + escapeHtml(item) + "</li>";
      })
      .join("");
    const tags = (project.tech || [])
      .map(function (item) {
        return "<li>" + escapeHtml(item) + "</li>";
      })
      .join("");
    const gallery = (project.images || [])
      .map(function (image) {
        return (
          "<figure>" +
          '<img src="' +
          escapeHtml(image.src) +
          '" alt="' +
          escapeHtml(image.alt || project.title) +
          '">' +
          (image.caption ? "<figcaption>" + escapeHtml(image.caption) + "</figcaption>" : "") +
          "</figure>"
        );
      })
      .join("");
    const live = project.liveUrl
      ? '<a class="btn btn-primary" href="' +
        escapeHtml(project.liveUrl) +
        '" rel="noopener noreferrer" target="_blank">Open live app</a>'
      : "";
    const repo = project.repoUrl
      ? '<a class="btn btn-ghost" href="' +
        escapeHtml(project.repoUrl) +
        '" rel="noopener noreferrer" target="_blank">View repository</a>'
      : "";

    caseBody.innerHTML =
      '<h2 id="case-title">' +
      escapeHtml(project.title) +
      "</h2>" +
      "<p class='muted'>" +
      escapeHtml(project.tagline || "") +
      "</p>" +
      '<div class="project-meta" style="margin-top:0.9rem">' +
      '<span class="status-pill">' +
      escapeHtml(project.status || "Project") +
      "</span>" +
      (project.category
        ? '<span class="project-date">' + escapeHtml(project.category) + "</span>"
        : "") +
      '<span class="project-date">' +
      formatDate(project.date) +
      "</span></div>" +
      (project.image
        ? '<div class="case-hero"><img src="' +
          escapeHtml(project.image) +
          '" alt="' +
          escapeHtml(project.title) +
          ' interface"></div>'
        : "") +
      '<div class="project-actions">' +
      live +
      repo +
      "</div>" +
      '<div class="case-block"><h3>The problem</h3><p>' +
      escapeHtml(project.problem || project.description) +
      "</p></div>" +
      '<div class="case-block"><h3>What I built</h3><p>' +
      escapeHtml(project.built || "") +
      "</p></div>" +
      '<div class="case-block"><h3>Result</h3><p>' +
      escapeHtml(project.result || "") +
      "</p></div>" +
      (features
        ? '<div class="case-block"><h3>Features</h3><ul>' + features + "</ul></div>"
        : "") +
      (tags ? '<div class="case-block"><h3>Tech stack</h3><ul class="tag-list">' + tags + "</ul></div>" : "") +
      (gallery ? '<div class="case-block"><h3>Interface</h3><div class="case-gallery">' + gallery + "</div></div>" : "") +
      (project.disclaimer
        ? '<aside class="disclaimer"><h3>Note</h3><p>' + escapeHtml(project.disclaimer) + "</p></aside>"
        : "");
  }

  function openCaseStudy(project) {
    if (!caseStudy || !project) return;
    lastFocus = document.activeElement;
    renderCaseStudy(project);
    caseStudy.hidden = false;
    document.body.style.overflow = "hidden";
    document.title = project.title + " — Shubham Shrimankar";
    if (casePanel) casePanel.focus();
  }

  function closeCaseStudy() {
    if (!caseStudy || caseStudy.hidden) return;
    caseStudy.hidden = true;
    document.body.style.overflow = "";
    document.title = PAGE_TITLE;
    if (location.hash.indexOf("#/projects/") === 0) {
      history.replaceState(null, "", "#projects");
    }
    if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
  }

  function syncCaseFromHash() {
    const match = location.hash.match(/^#\/projects\/([a-z0-9-]+)$/i);
    if (!match) {
      if (caseStudy && !caseStudy.hidden) closeCaseStudy();
      return;
    }
    const project = projects.find(function (item) {
      return item.id === match[1];
    });
    if (project && project.pageUrl) {
      window.location.href = project.pageUrl;
      return;
    }
    if (project) openCaseStudy(project);
  }

  if (caseStudy) {
    caseStudy.addEventListener("click", function (event) {
      if (event.target && event.target.hasAttribute("data-close-case")) {
        closeCaseStudy();
      }
    });
  }

  window.addEventListener("hashchange", syncCaseFromHash);

  function loadProjects() {
    return fetch("data/projects.json", { cache: "no-cache" })
      .then(function (response) {
        if (!response.ok) throw new Error("Could not load projects");
        return response.json();
      })
      .then(function (payload) {
        projects = Array.isArray(payload.projects) ? payload.projects : [];
        updateFilterTabs();
        applyProjectFilter(projectFilter);
        syncCaseFromHash();
      })
      .catch(function () {
        if (projectGrid) {
          projectGrid.innerHTML =
            "<p class='muted'>Projects could not be loaded. Open <a href='https://indian-stock-quant.apps.grok.bot' rel='noopener noreferrer' target='_blank'>Indian Stock Quant</a> directly.</p>";
        }
      });
  }

  function readRepoCache() {
    try {
      const raw = localStorage.getItem(REPO_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.repos)) return null;
      return parsed;
    } catch (error) {
      return null;
    }
  }

  function writeRepoCache(repos) {
    try {
      localStorage.setItem(
        REPO_CACHE_KEY,
        JSON.stringify({ savedAt: Date.now(), repos: repos })
      );
    } catch (error) {
      /* ignore quota errors */
    }
  }

  function renderRepos(repos, note) {
    if (!repoGrid) return;
    if (!repos.length) {
      repoGrid.innerHTML =
        "<p class='muted'>No public repositories are available to show right now. Visit <a href='https://github.com/" +
        GITHUB_USER +
        "' rel='noopener noreferrer' target='_blank'>GitHub</a>.</p>";
    } else {
      repoGrid.innerHTML = repos
        .map(function (repo) {
          return (
            '<a class="repo-card reveal" href="' +
            escapeHtml(repo.html_url) +
            '" rel="noopener noreferrer" target="_blank">' +
            "<h3>" +
            escapeHtml(repo.name) +
            "</h3>" +
            "<p>" +
            escapeHtml(repo.description || "Public GitHub repository.") +
            "</p>" +
            '<div class="repo-meta">' +
            "<span>" +
            escapeHtml(repo.language || "Code") +
            "</span>" +
            "<span>" +
            String(repo.stargazers_count || 0) +
            " stars</span>" +
            "<span>Updated " +
            formatDate(repo.updated_at) +
            "</span>" +
            "</div></a>"
          );
        })
        .join("");
      observeReveals(repoGrid);
    }
    if (reposNote) {
      if (note) {
        reposNote.hidden = false;
        reposNote.textContent = note;
      } else {
        reposNote.hidden = true;
        reposNote.textContent = "";
      }
    }
  }

  function loadRepos() {
    const cached = readRepoCache();
    const fresh = cached && Date.now() - cached.savedAt < REPO_CACHE_TTL;
    if (fresh) {
      renderRepos(cached.repos);
      return;
    }

    fetch("https://api.github.com/users/" + GITHUB_USER + "/repos?per_page=100&sort=updated", {
      headers: { Accept: "application/vnd.github+json" }
    })
      .then(function (response) {
        if (response.status === 403 || response.status === 429) {
          const error = new Error("rate-limited");
          error.rateLimited = true;
          throw error;
        }
        if (!response.ok) throw new Error("github-error");
        return response.json();
      })
      .then(function (repos) {
        const publicRepos = (Array.isArray(repos) ? repos : [])
          .filter(function (repo) {
            return repo && !repo.fork && !repo.private;
          })
          .sort(function (a, b) {
            return new Date(b.updated_at) - new Date(a.updated_at);
          });
        writeRepoCache(publicRepos);
        renderRepos(publicRepos);
      })
      .catch(function (error) {
        if (cached && cached.repos) {
          renderRepos(
            cached.repos,
            error.rateLimited
              ? "GitHub rate limit reached. Showing the last cached repository list."
              : "Live GitHub data is unavailable. Showing the last cached repository list."
          );
          return;
        }
        renderRepos(
          [],
          error.rateLimited
            ? "GitHub rate limit reached. Open the GitHub profile to see current repositories."
            : "Repositories could not be loaded right now."
        );
      });
  }

  Array.from(document.querySelectorAll(".project-filters .filter-btn")).forEach(function (button) {
    button.addEventListener("click", function () {
      applyProjectFilter(button.getAttribute("data-filter"));
    });
  });

  loadProjects();
  loadRepos();
})();
