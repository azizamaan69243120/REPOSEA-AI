// ==========================================================
// REPOSITORIES & INDEXING PAGE LOGIC
// ==========================================================

const repoSearchInput = document.getElementById("repoSearchInput");
const directIndexBtn = document.getElementById("directIndexBtn");
const githubSearchBtn = document.getElementById("githubSearchBtn");
const githubTokenInput = document.getElementById("githubTokenInput");
const indexingProgressBox = document.getElementById("indexingProgressBox");
const progressTitle = document.getElementById("progressTitle");
const progressBar = document.getElementById("progressBar");
const progressLog = document.getElementById("progressLog");
const progressSpinner = document.getElementById("progressSpinner");
const searchResultsSection = document.getElementById("searchResultsSection");
const searchResultsSubtitle = document.getElementById("searchResultsSubtitle");
const clearSearchBtn = document.getElementById("clearSearchBtn");
const repoList = document.getElementById("repoList");
const connectedReposGrid = document.getElementById("connectedReposGrid");
const connectedReposCountBadge = document.getElementById("connectedReposCountBadge");

// Listen for repositories loaded event
window.addEventListener("repositoriesLoaded", (e) => {
  renderConnectedReposGrid(e.detail || []);
});

window.addEventListener("repoSwitched", () => {
  if (typeof fetchRepositories === "function") {
    fetchRepositories();
  }
});

function renderConnectedReposGrid(repos) {
  if (connectedReposCountBadge) {
    connectedReposCountBadge.textContent = `${repos.length} ${repos.length === 1 ? 'Repository' : 'Repositories'}`;
  }

  if (!connectedReposGrid) return;
  if (!repos || repos.length === 0) {
    connectedReposGrid.innerHTML = `
      <div style="grid-column: 1 / -1; padding: 32px 20px; text-align: center; color: var(--text-muted); background: var(--bg-subtle); border-radius: var(--radius-md);">
        <div style="font-weight: 600; color: var(--text-main);">No repositories connected yet</div>
        <div style="font-size: 0.84rem; margin-top: 4px;">Enter a GitHub URL above and click <strong>Index Repo</strong> to connect your first codebase.</div>
      </div>
    `;
    return;
  }

  connectedReposGrid.innerHTML = repos.map((repo) => `
    <div class="connected-repo-card ${repo.isActive ? 'active-card' : ''}">
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 10px;">
        <div style="display: flex; align-items: center; gap: 10px; min-width: 0;">
          <div style="min-width: 0;">
            <a href="${repo.url}" target="_blank" style="font-weight: 700; font-size: 0.95rem; color: var(--text-main); text-decoration: none; word-break: break-all;" title="${escapeHtml(repo.url)}">
              ${escapeHtml(repo.name || repo.id)}
            </a>
            <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 2px;">
              ${repo.indexedAt ? new Date(repo.indexedAt).toLocaleDateString() : 'Connected'} &bull; <strong>${repo.filesCount || 0} files</strong> indexed
            </div>
          </div>
        </div>
        <div>
          ${repo.isActive
      ? `<span class="repo-badge-active">Active</span>`
      : `<span class="repo-badge-inactive">Idle</span>`}
        </div>
      </div>

      <div style="display: flex; gap: 8px; margin-top: auto; padding-top: 8px; border-top: 1px solid var(--border); flex-wrap: wrap;">
        ${repo.isActive
      ? `<a href="index.html" class="btn btn-secondary btn-sm" style="flex: 1; text-decoration: none; justify-content: center;">
               Chat
             </a>`
      : `<button type="button" class="btn btn-primary btn-sm" style="flex: 1;" onclick="switchRepository('${escapeHtml(repo.id)}')">
               Switch to Repo
             </button>`
    }
        <a href="overview.html" class="btn btn-secondary btn-sm" style="text-decoration: none;">
          Overview
        </a>
        <button type="button" class="btn btn-danger btn-sm" title="Remove repository" onclick="confirmDeleteRepo('${escapeHtml(repo.id)}', '${escapeHtml(repo.name)}')">
          Delete
        </button>
      </div>
    </div>
  `).join("");
}

window.confirmDeleteRepo = async function (repoId, repoName) {
  if (!confirm(`Are you sure you want to disconnect repository "${repoName || repoId}"?`)) {
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/api/repository/${encodeURIComponent(repoId)}`, {
      method: "DELETE",
    });

    const data = await res.json();
    if (res.ok) {
      showToast("Repository disconnected successfully");
      if (typeof fetchRepositories === "function") await fetchRepositories();
      if (typeof fetchActiveRepo === "function") await fetchActiveRepo();
    } else {
      showToast(data.error || "Failed to delete repository");
    }
  } catch (err) {
    showToast("Could not disconnect repository");
  }
};

window.setAndIndex = function (url) {
  if (repoSearchInput) repoSearchInput.value = url;
  startIndexing(url);
};

function isValidRepoInput(q) {
  if (!q) return false;
  const trimmed = q.trim();
  const isGithubUrl = /(?:https?:\/\/)?(?:www\.)?github\.com\/[^\/\s]+\/[^\/\s#?]+/i.test(trimmed);
  const isShorthand = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(trimmed);
  return isGithubUrl || isShorthand || trimmed.toLowerCase() === "local";
}

if (directIndexBtn) {
  directIndexBtn.addEventListener("click", () => {
    const url = repoSearchInput ? repoSearchInput.value.trim() : "";
    if (!url) {
      showToast("Enter a GitHub repository URL (e.g. owner/repo)");
      return;
    }
    if (!isValidRepoInput(url)) {
      handleSearch();
      return;
    }
    startIndexing(url);
  });
}

if (githubSearchBtn) {
  githubSearchBtn.addEventListener("click", handleSearch);
}

if (clearSearchBtn) {
  clearSearchBtn.addEventListener("click", () => {
    if (searchResultsSection) searchResultsSection.style.display = "none";
    if (repoList) repoList.innerHTML = "";
  });
}

if (repoSearchInput) {
  repoSearchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      const q = repoSearchInput.value.trim();
      if (isValidRepoInput(q)) {
        startIndexing(q);
      } else {
        handleSearch();
      }
    }
  });
}

window.startIndexing = async function (url) {
  const token = githubTokenInput ? githubTokenInput.value.trim() : "";

  if (indexingProgressBox) indexingProgressBox.style.display = "block";
  if (directIndexBtn) directIndexBtn.disabled = true;
  if (progressTitle) progressTitle.textContent = `Indexing: ${url.split("/").slice(-2).join("/")}`;
  if (progressSpinner) progressSpinner.style.display = "block";
  if (progressBar) {
    progressBar.style.width = "8%";
    progressBar.style.background = "linear-gradient(90deg, #2563eb, #7c3aed)";
  }
  if (progressLog) progressLog.textContent = "Starting indexing pipeline...";

  setStepStatus(1, "active");
  setStepStatus(2, "");
  setStepStatus(3, "");
  setStepStatus(4, "");
  setStepStatus(5, "");

  // Poll live progress from backend while /add-repo runs
  const pollInterval = setInterval(async () => {
    try {
      const pRes = await fetch(`${API_BASE}/api/index-progress?url=${encodeURIComponent(url)}`);
      if (!pRes.ok) return;
      const { progress } = await pRes.json();
      if (!progress || progress.status === "error") return;

      const stepNum = Math.min(5, Math.max(1, Number(progress.step) || 1));
      for (let s = 1; s <= 5; s++) {
        if (s < stepNum) setStepStatus(s, "done");
        else if (s === stepNum) setStepStatus(s, progress.status === "completed" ? "done" : "active");
        else setStepStatus(s, "");
      }
      if (progressBar && typeof progress.percent === "number") {
        progressBar.style.width = `${Math.max(8, Math.min(100, progress.percent))}%`;
      }
      if (progressLog && progress.detail) {
        progressLog.textContent = progress.detail;
      }
    } catch {}
  }, 500);

  try {
    const res = await fetch(`${API_BASE}/add-repo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ githubURL: url, githubToken: token || undefined }),
    });

    clearInterval(pollInterval);

    const data = await res.json();
    if (res.ok) {
      setStepStatus(1, "done");
      setStepStatus(2, "done");
      setStepStatus(3, "done");
      setStepStatus(4, "done");
      setStepStatus(5, "done");
      if (progressBar) progressBar.style.width = "100%";
      if (progressSpinner) progressSpinner.style.display = "none";
      if (progressLog) {
        const timeText = data.elapsedSeconds ? ` in ${data.elapsedSeconds}s` : "";
        progressLog.textContent = `Indexing complete! Indexed ${data.filesIndexed || 0} files${timeText}.`;
      }

      showToast("Repository indexed successfully!");
      if (typeof fetchRepositories === "function") await fetchRepositories();
      if (typeof fetchActiveRepo === "function") await fetchActiveRepo();

      setTimeout(() => {
        window.location.href = "index.html";
      }, 1000);
    } else {
      if (progressBar) {
        progressBar.style.width = "100%";
        progressBar.style.background = "var(--rose)";
      }
      if (progressSpinner) progressSpinner.style.display = "none";
      const rawMsg = data.details || data.error || "Failed to index repository";
      if (progressLog) progressLog.textContent = `Indexing failed: ${rawMsg}`;
      showToast(rawMsg);
    }
  } catch (err) {
    clearInterval(pollInterval);
    if (progressBar) {
      progressBar.style.width = "100%";
      progressBar.style.background = "var(--rose)";
    }
    if (progressSpinner) progressSpinner.style.display = "none";
    if (progressLog) {
      progressLog.textContent = `Connection error: ${err.message}. Please check if server is running.`;
    }
    showToast("Could not connect to backend server");
  } finally {
    clearInterval(pollInterval);
    if (directIndexBtn) directIndexBtn.disabled = false;
  }
};

async function handleSearch() {
  const q = repoSearchInput ? repoSearchInput.value.trim() : "";
  if (!q) {
    showToast("Enter a language, keyword, or GitHub URL to search");
    return;
  }

  const token = githubTokenInput ? githubTokenInput.value.trim() : "";

  if (githubSearchBtn) {
    githubSearchBtn.disabled = true;
    githubSearchBtn.innerHTML = `<div class="spinner" style="border-top-color:var(--text-main);"></div>`;
  }

  if (searchResultsSection) searchResultsSection.style.display = "block";
  if (searchResultsSubtitle) {
    searchResultsSubtitle.textContent = `Searching GitHub repositories for "${q}"...`;
  }
  if (repoList) {
    repoList.innerHTML = `
      <div style="grid-column: 1 / -1; display: flex; align-items: center; gap: 10px; padding: 16px; color: var(--text-muted); font-size: 0.88rem;">
        <div class="spinner"></div>
        <span>Fetching matching GitHub repositories for <strong>${escapeHtml(q)}</strong>...</span>
      </div>
    `;
  }

  try {
    const res = await fetch(`${API_BASE}/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: q, githubToken: token || undefined }),
    });

    const data = await res.json();
    if (res.ok) {
      renderSearchResults(data.results, q);
    } else {
      const errMsg = data.details || data.error || "Search failed";
      showToast(errMsg);
      if (searchResultsSubtitle) searchResultsSubtitle.textContent = `Search failed for "${q}"`;
      if (repoList) {
        repoList.innerHTML = `<p style="grid-column: 1 / -1; color: var(--rose); font-size: 0.88rem; padding: 12px;">${escapeHtml(errMsg)}</p>`;
      }
    }
  } catch (err) {
    showToast("Could not reach backend");
    if (searchResultsSubtitle) searchResultsSubtitle.textContent = `Connection error`;
    if (repoList) {
      repoList.innerHTML = `<p style="grid-column: 1 / -1; color: var(--rose); font-size: 0.88rem; padding: 12px;">Could not reach backend server. Make sure the server is running.</p>`;
    }
  } finally {
    if (githubSearchBtn) {
      githubSearchBtn.disabled = false;
      githubSearchBtn.innerHTML = `Search`;
    }
  }
}

function renderSearchResults(repos, query = "") {
  if (searchResultsSection) searchResultsSection.style.display = "block";
  if (!repoList) return;
  repoList.innerHTML = "";

  if (searchResultsSubtitle) {
    const count = repos ? repos.length : 0;
    searchResultsSubtitle.textContent = query
      ? `Found ${count} ${count === 1 ? "repository" : "repositories"} on GitHub for "${query}"`
      : `Found ${count} matching ${count === 1 ? "repository" : "repositories"}`;
  }

  if (!repos || repos.length === 0) {
    repoList.innerHTML = `<p style="grid-column: 1 / -1; color: var(--text-muted); font-size: 0.88rem; padding: 12px;">No matching repositories found on GitHub.</p>`;
    return;
  }

  repos.forEach((repo) => {
    const card = document.createElement("div");
    card.className = "repo-card";
    card.innerHTML = `
      <div class="repo-card-top">
        <img src="${repo.avatar || 'https://github.githubassets.com/favicons/favicon.svg'}" class="repo-avatar" alt="Avatar"/>
        <div style="flex: 1; overflow: hidden;">
          <a href="${escapeHtml(repo.url)}" target="_blank" rel="noopener noreferrer" class="repo-title-link">${escapeHtml(repo.name)}</a>
          <div style="font-size: 0.78rem; color: var(--text-muted);">${escapeHtml(repo.owner)}</div>
        </div>
      </div>
      <div class="repo-desc">${escapeHtml(repo.description)}</div>
      <div class="repo-stats">
        <span>Stars: ${repo.stars}</span>
        <span>Forks: ${repo.forks}</span>
        <span>${escapeHtml(repo.language)}</span>
      </div>
      ${repo.relevanceSummary ? `<div class="relevance-tag">${escapeHtml(repo.relevanceSummary)}</div>` : ''}
      <button type="button" class="btn btn-primary btn-sm index-candidate-btn" style="margin-top: auto;">
        Index &amp; Chat
      </button>
    `;
    const btn = card.querySelector(".index-candidate-btn");
    if (btn) {
      btn.addEventListener("click", () => startIndexing(repo.url));
    }
    repoList.appendChild(card);
  });

  if (searchResultsSection) {
    searchResultsSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

function setStepStatus(stepNum, status) {
  const el = document.getElementById(`pStep${stepNum}`);
  if (el) {
    el.className = `progress-step ${status}`;
  }
}

