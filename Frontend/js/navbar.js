// ==========================================================
// SHARED NAVBAR & MULTI-REPO SWITCHER
// ==========================================================

const serverDot = document.getElementById("serverDot");
const serverStatusText = document.getElementById("serverStatusText");
const apiPoolBadge = document.getElementById("apiPoolBadge");
const apiPoolText = document.getElementById("apiPoolText");
const repoSelectBtn = document.getElementById("repoSelectBtn");
const repoDropdownMenu = document.getElementById("repoDropdownMenu");
const repoDropdownList = document.getElementById("repoDropdownList");
const repoSelectorWrapper = document.getElementById("repoSelectorWrapper");
const activeRepoName = document.getElementById("activeRepoName");
const activeRepoCount = document.getElementById("activeRepoCount");

let currentActiveRepoUrl = "";
let connectedRepositories = [];

// Highlight active tab according to current page
function highlightCurrentNav() {
  const currentPath = window.location.pathname.toLowerCase();
  const navTabs = document.querySelectorAll(".nav-tabs .tab-btn");
  
  navTabs.forEach(btn => {
    const page = btn.getAttribute("data-page");
    const href = btn.getAttribute("href")?.toLowerCase() || "";
    
    const isChat = (page === "chat" || href.includes("index.html")) && 
      (currentPath.endsWith("/") || currentPath.endsWith("index.html") || currentPath.endsWith("/chat"));
    const isSearch = (page === "search" || href.includes("search.html")) && 
      (currentPath.includes("search") || currentPath.includes("complete"));
    const isOverview = (page === "overview" || href.includes("overview.html")) && currentPath.includes("overview");
    const isRepos = (page === "repositories" || href.includes("repositories.html")) && currentPath.includes("repositor");

    if (isChat || isSearch || isOverview || isRepos) {
      btn.classList.add("active");
    } else {
      btn.classList.remove("active");
    }
  });
}

// Toggle multi-repo dropdown
window.toggleRepoDropdown = function(force) {
  if (!repoDropdownMenu) return;
  if (typeof force === "boolean") {
    repoDropdownMenu.classList.toggle("show", force);
  } else {
    repoDropdownMenu.classList.toggle("show");
  }
};

if (repoSelectBtn) {
  repoSelectBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleRepoDropdown();
  });
}

document.addEventListener("click", (e) => {
  if (repoSelectorWrapper && !repoSelectorWrapper.contains(e.target)) {
    toggleRepoDropdown(false);
  }
});

// Check Server Health & 4-Key API Pool
async function checkHealth() {
  try {
    const res = await fetch(`${API_BASE}/api/health`, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      if (serverDot) serverDot.className = "status-dot online";
      if (serverStatusText) serverStatusText.textContent = "Online";
    } else {
      throw new Error();
    }
  } catch {
    if (serverDot) serverDot.className = "status-dot offline";
    if (serverStatusText) serverStatusText.textContent = "Offline";
  }

  try {
    const poolRes = await fetch(`${API_BASE}/api/api-status`);
    if (poolRes.ok) {
      const poolData = await poolRes.json();
      if (apiPoolText) {
        apiPoolText.textContent = `${poolData.activeKeys || 4}/${poolData.totalKeys || 4} APIs Active`;
      }
    }
  } catch {}
}

// Fetch connected repositories list for navbar dropdown
async function fetchRepositories() {
  try {
    const res = await fetch(`${API_BASE}/api/repositories`);
    if (res.ok) {
      const data = await res.json();
      connectedRepositories = data.repositories || [];
      renderNavbarDropdown(connectedRepositories);
      window.dispatchEvent(new CustomEvent("repositoriesLoaded", { detail: connectedRepositories }));
    }
  } catch (err) {
    console.warn("Could not fetch repositories list:", err.message);
  }
}

// Fetch currently active repository
async function fetchActiveRepo() {
  try {
    const res = await fetch(`${API_BASE}/api/active-repo`);
    if (res.ok) {
      const data = await res.json();
      if (data && (data.name || data.githubURL || data.url)) {
        window.activeRepoData = data;
        currentActiveRepoUrl = data.githubURL || data.url || data.name;
        const shortName = data.name || (currentActiveRepoUrl ? currentActiveRepoUrl.split("/").slice(-2).join("/") : "Active Codebase");
        if (activeRepoName) activeRepoName.textContent = shortName;
        if (activeRepoCount) activeRepoCount.textContent = `(${data.filesCount || 0} files)`;
        
        window.dispatchEvent(new CustomEvent("activeRepoLoaded", { detail: data }));
      }
    }
  } catch (e) {
    if (activeRepoName) activeRepoName.textContent = "No repo loaded";
  }
}

// Render dropdown items in navbar
function renderNavbarDropdown(repos) {
  if (!repoDropdownList) return;
  if (!repos || repos.length === 0) {
    repoDropdownList.innerHTML = `<div style="padding: 8px 10px; color: var(--text-muted); font-size: 0.8rem;">No repositories connected yet.</div>`;
    return;
  }

  repoDropdownList.innerHTML = repos.map((repo) => `
    <div class="repo-dropdown-item ${repo.isActive ? 'active' : ''}" onclick="switchRepository('${escapeHtml(repo.id)}')">
      <div style="display: flex; align-items: center; gap: 8px; overflow: hidden;">
        <span style="font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 170px;">
          ${escapeHtml(repo.name || repo.id)}
        </span>
      </div>
      <span style="font-size: 0.73rem; opacity: 0.75;">${repo.filesCount || 0} files</span>
    </div>
  `).join("");
}

// Switch active repository from anywhere
window.switchRepository = async function(repoId) {
  toggleRepoDropdown(false);
  showToast("Switching active repository...");

  try {
    const res = await fetch(`${API_BASE}/api/switch-repo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repoId }),
    });

    const data = await res.json();
    if (res.ok) {
      const switched = data.activeRepository;
      showToast(`Switched to ${switched.name}`);
      await fetchRepositories();
      await fetchActiveRepo();

      // Notify whatever page is currently open to update its view!
      window.dispatchEvent(new CustomEvent("repoSwitched", { detail: switched }));
    } else {
      showToast(data.error || "Failed to switch repository");
    }
  } catch (err) {
    showToast("Error connecting to server to switch repository");
  }
};

// Initialize navbar
highlightCurrentNav();
checkHealth();
setInterval(checkHealth, 12000);
fetchRepositories();
fetchActiveRepo();

