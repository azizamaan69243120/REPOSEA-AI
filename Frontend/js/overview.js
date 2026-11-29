// ==========================================================
// REPOSITORY SUMMARY (15 DETAILED TECHNICAL SECTIONS) LOGIC
// ==========================================================

const summaryLoading = document.getElementById("summaryLoading");
const summaryContent = document.getElementById("summaryContent");
const summaryEmpty = document.getElementById("summaryEmpty");
const loadSummaryBtn = document.getElementById("loadSummaryBtn");
const refreshSummaryBtn = document.getElementById("refreshSummaryBtn");
const copySummaryBtn = document.getElementById("copySummaryBtn");
const loadingTitle = document.getElementById("loadingTitle");
const loadingSubtitle = document.getElementById("loadingSubtitle");
const loadingProgressBar = document.getElementById("loadingProgressBar");

let currentSummary = null;
let activeTechFilter = "all";
let activeFeatureFilter = "all";
let activeEndpointFilter = "all";
let activeIssueFilter = "all";
let selectedTreeNode = null;

// Setup event listeners
if (loadSummaryBtn) {
  loadSummaryBtn.addEventListener("click", () => fetchRepoSummary(true));
}
if (refreshSummaryBtn) {
  refreshSummaryBtn.addEventListener("click", () => fetchRepoSummary(true));
}
if (copySummaryBtn) {
  copySummaryBtn.addEventListener("click", copyFullMarkdownSummary);
}

// Re-fetch when repository is switched via navbar
window.addEventListener("repoSwitched", () => {
  fetchRepoSummary(false);
});

// Setup quick-nav smooth scroll and scroll spy
initQuickNav();

/**
 * Fetches repository summary from backend.
 */
async function fetchRepoSummary(force = false) {
  if (summaryEmpty) summaryEmpty.style.display = "none";
  if (summaryContent) summaryContent.style.display = "none";
  if (summaryLoading) summaryLoading.style.display = "block";

  if (loadingProgressBar) loadingProgressBar.style.width = "25%";
  if (loadingTitle) loadingTitle.textContent = force ? "Analyzing Repository & Synthesizing 15 Sections..." : "Loading Repository Summary...";

  try {
    const endpoint = force ? `${API_BASE}/summarize-repo` : `${API_BASE}/api/repo-summary`;
    const options = force
      ? {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceRefresh: true }),
      }
      : { method: "GET" };

    if (loadingProgressBar) loadingProgressBar.style.width = "65%";
    const res = await fetch(endpoint, options);

    if (res.ok) {
      if (loadingProgressBar) loadingProgressBar.style.width = "95%";
      const data = await res.json();
      const summary = data.summary || data;
      currentSummary = summary;
      render15SectionSummary(summary);
      if (summaryContent) summaryContent.style.display = "block";
    } else {
      if (summaryEmpty) summaryEmpty.style.display = "block";
    }
  } catch (err) {
    console.error("Error fetching repository summary:", err);
    if (summaryEmpty) summaryEmpty.style.display = "block";
  } finally {
    if (summaryLoading) summaryLoading.style.display = "none";
  }
}

/**
 * Master Render Routine for all 15 Sections.
 */
function render15SectionSummary(s) {
  if (!s) return;

  // Render Top Active Project Header Banner
  const heroProjectName = document.getElementById("heroProjectName");
  const heroRepoUrl = document.getElementById("heroRepoUrl");
  const heroRepoLink = document.getElementById("heroRepoLink");
  const heroProjectCategory = document.getElementById("heroProjectCategory");
  const heroFilesCount = document.getElementById("heroFilesCount");
  const heroLinesCount = document.getElementById("heroLinesCount");
  const heroPrimaryLang = document.getElementById("heroPrimaryLang");
  const heroAnalysisBadge = document.getElementById("heroAnalysisBadge");

  const projName = s.overview?.projectName || (s.repository ? s.repository.split("/").slice(-2).join("/") : "Active Codebase");
  const repoUrl = s.repository || s.url || s.githubURL || "Local Repository";

  if (heroProjectName) heroProjectName.textContent = projName;
  if (heroRepoUrl) heroRepoUrl.textContent = repoUrl;
  if (heroRepoLink) {
    if (repoUrl.startsWith("http")) {
      heroRepoLink.href = repoUrl;
      heroRepoLink.style.display = "inline-flex";
    } else {
      heroRepoLink.removeAttribute("href");
    }
  }
  if (heroProjectCategory) heroProjectCategory.textContent = s.overview?.projectCategory || "Software Application";
  if (heroFilesCount) heroFilesCount.textContent = s.filesCount || s.analysisMetadata?.filesAnalyzed || (s.projectStructure?.fileTree?.length) || 0;
  if (heroLinesCount) heroLinesCount.textContent = (s.analysisMetadata?.totalLinesOfCode || 0).toLocaleString();

  const langs = Object.keys(s.analysisMetadata?.languages || {});
  if (heroPrimaryLang) heroPrimaryLang.textContent = langs[0] || (s.technologyStack?.find((t) => t.category.includes("Language"))?.technology) || "Source";
  if (heroAnalysisBadge) heroAnalysisBadge.textContent = `Analysis v${s.analysisVersion || "2.0.0"}`;

  // 01. Project Overview
  renderSection01Overview(s.overview, s);

  // 02. Technology Stack
  renderSection02TechStack(s.technologyStack, s.analysisMetadata);

  // 03. Architecture Overview
  renderSection03Architecture(s.architecture);

  // 04. Project Structure & Interactive Explorer
  renderSection04Structure(s.projectStructure, s.analysisMetadata);

  // 05. Key Features
  renderSection05Features(s.keyFeatures);

  // 06. Dependencies and Packages
  renderSection06Dependencies(s.dependencies);

  // 07. Entry Points
  renderSection07EntryPoints(s.entryPoints);

  // 08. Core Modules
  renderSection08CoreModules(s.coreModules);

  // 09. API Endpoints
  renderSection09ApiEndpoints(s.apiEndpoints);

  // 10. Database Overview
  renderSection10Database(s.databaseOverview);

  // 11. Application Workflow
  renderSection11Workflow(s.applicationWorkflow);

  // 12. Authentication and Security
  renderSection12Security(s.authenticationSecurity);

  // 13. External Integrations
  renderSection13Integrations(s.externalIntegrations);

  // 14. Setup and Installation
  renderSection14Setup(s.setupInstallation);

  // 15. Important Observations and Potential Issues
  renderSection15Observations(s.importantObservations);
}

// ==========================================================
// 01. PROJECT OVERVIEW
// ==========================================================
function renderSection01Overview(ov = {}, fullDoc = {}) {
  // 1. Project Name & Header Badges
  const ovProjectName = document.getElementById("ovProjectName");
  const ovDetailBadges = document.getElementById("ovDetailBadges");
  const ovProjectDescription = document.getElementById("ovProjectDescription");
  const ovOverallFunctionality = document.getElementById("ovOverallFunctionality");

  const projName = ov.projectName || (fullDoc.repository ? fullDoc.repository.split("/").slice(-2).join("/") : "Active Repository");
  if (ovProjectName) ovProjectName.textContent = projName;

  if (ovDetailBadges) {
    const langs = Object.keys(fullDoc.analysisMetadata?.languages || {});
    ovDetailBadges.innerHTML = `
      <span class="badge badge-confirmed">${escapeHtml(ov.projectCategory || "Developer Tool")}</span>
      <span class="badge badge-inferred">${fullDoc.filesCount || fullDoc.analysisMetadata?.filesAnalyzed || 0} Files</span>
      <span class="badge badge-inferred">${(fullDoc.analysisMetadata?.totalLinesOfCode || 0).toLocaleString()} LOC</span>
      ${langs[0] ? `<span class="badge badge-confirmed">${escapeHtml(langs[0])}</span>` : ""}
      <span class="badge badge-unknown">${fullDoc.generatedAt ? new Date(fullDoc.generatedAt).toLocaleDateString() : "Active"}</span>
    `;
  }

  // 2. Project Description
  if (ovProjectDescription) {
    ovProjectDescription.textContent = ov.projectDescription || ov.simpleExplanation || "Modular software repository with structured architectural components.";
  }

  // 3. Overall Functionality
  if (ovOverallFunctionality) {
    ovOverallFunctionality.textContent = ov.overallFunctionality || "Provides end-to-end execution across client requests, background business services, and local or remote data storage.";
  }

  const badgesContainer = document.getElementById("overviewBadges");
  if (badgesContainer) {
    badgesContainer.innerHTML = `
      <span class="badge badge-confirmed">${escapeHtml(ov.projectCategory || "Software Repository")}</span>
      <span class="badge badge-inferred">${fullDoc.filesCount || fullDoc.analysisMetadata?.filesAnalyzed || 0} Files</span>
      <span class="badge badge-confirmed">Analysis v${escapeHtml(fullDoc.analysisVersion || "2.0")}</span>
    `;
  }

  // Dual explanation
  const btnSimple = document.getElementById("btnExplainSimple");
  const btnTech = document.getElementById("btnExplainTech");
  const boxSimple = document.getElementById("explainSimpleBox");
  const boxTech = document.getElementById("explainTechBox");

  if (boxSimple) boxSimple.textContent = ov.simpleExplanation || ov.projectDescription || "No explanation available.";
  if (boxTech) boxTech.textContent = ov.technicalExplanation || ov.projectDescription || "No technical explanation available.";

  if (btnSimple && btnTech && boxSimple && boxTech) {
    btnSimple.onclick = () => {
      btnSimple.classList.add("active");
      btnTech.classList.remove("active");
      boxSimple.style.display = "block";
      boxTech.style.display = "none";
    };
    btnTech.onclick = () => {
      btnTech.classList.add("active");
      btnSimple.classList.remove("active");
      boxSimple.style.display = "none";
      boxTech.style.display = "block";
    };
  }

  const elMainPurpose = document.getElementById("ovMainPurpose");
  if (elMainPurpose) elMainPurpose.textContent = ov.mainPurpose || ov.projectDescription || "-";

  const elProblem = document.getElementById("ovProblemStatement");
  if (elProblem) elProblem.textContent = ov.problemStatement || "Addresses modular domain requirements.";

  const elSolved = document.getElementById("ovProblemsSolved");
  if (elSolved) {
    elSolved.innerHTML = "";
    (ov.problemsSolved || ["Automates codebase operations", "Eliminates manual investigation overhead"]).forEach((p) => {
      const li = document.createElement("li");
      li.textContent = p;
      elSolved.appendChild(li);
    });
  }

  const elUsers = document.getElementById("ovTargetUsers");
  if (elUsers) {
    elUsers.innerHTML = "";
    (ov.targetUsers || [{ role: "Developers", benefit: "Streamlines code inspection and discovery." }]).forEach((u) => {
      const div = document.createElement("div");
      div.style.cssText = "background:var(--bg-subtle); padding:8px 12px; border-radius:var(--radius-sm); font-size:0.86rem;";
      div.innerHTML = `<strong>${escapeHtml(u.role || "User")}:</strong> <span style="color:var(--text-body);">${escapeHtml(u.benefit || "")}</span>`;
      elUsers.appendChild(div);
    });
  }

  const elObjectives = document.getElementById("ovObjectives");
  if (elObjectives) {
    elObjectives.innerHTML = "";
    (ov.mainObjectives || ["Deliver robust modular software services."]).forEach((obj) => {
      const li = document.createElement("li");
      li.textContent = obj;
      elObjectives.appendChild(li);
    });
  }

  const elApps = document.getElementById("ovApplications");
  if (elApps) {
    elApps.innerHTML = "";
    (ov.realWorldApplications || ["Production application deployment."]).forEach((app) => {
      const li = document.createElement("li");
      li.textContent = app;
      elApps.appendChild(li);
    });
  }
}

// ==========================================================
// 02. TECHNOLOGY STACK
// ==========================================================
function renderSection02TechStack(stack = [], meta = {}) {
  const metricsEl = document.getElementById("techStackMetrics");
  if (metricsEl) {
    const total = stack.length;
    const confirmed = stack.filter((t) => t.status === "Confirmed").length;
    metricsEl.innerHTML = `
      <span class="badge badge-confirmed">${confirmed} Confirmed Active</span>
      <span class="badge badge-inferred">${total} Total Detected</span>
    `;
  }

  const tbody = document.getElementById("techTableBody");
  const filterInput = document.getElementById("techFilterInput");
  const catButtons = document.querySelectorAll("[data-tech-cat]");

  const renderRows = () => {
    if (!tbody) return;
    tbody.innerHTML = "";

    const query = (filterInput ? filterInput.value : "").toLowerCase().trim();

    const filtered = stack.filter((t) => {
      // Category filter
      if (activeTechFilter !== "all") {
        const cat = (t.category || "").toLowerCase();
        if (activeTechFilter === "language" && !cat.includes("language")) return false;
        if (activeTechFilter === "framework" && !cat.includes("framework")) return false;
        if (activeTechFilter === "database" && !cat.includes("database") && !cat.includes("orm")) return false;
        if (activeTechFilter === "ai" && !cat.includes("ai") && !cat.includes("llm") && !cat.includes("vector")) return false;
        if (activeTechFilter === "tool" && !cat.includes("tool") && !cat.includes("build") && !cat.includes("version")) return false;
      }
      // Query search
      if (query) {
        const hay = `${t.technology} ${t.category} ${t.purpose} ${t.usage} ${t.evidence}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:20px;">No technologies match filter criteria.</td></tr>`;
      return;
    }

    filtered.forEach((t) => {
      const tr = document.createElement("tr");
      const statusBadge = t.status === "Confirmed"
        ? `<span class="badge badge-confirmed">Confirmed</span>`
        : (t.status === "Inferred" ? `<span class="badge badge-inferred">Inferred</span>` : `<span class="badge badge-unknown">Unknown</span>`);

      tr.innerHTML = `
        <td><strong>${escapeHtml(t.technology)}</strong></td>
        <td><span class="feature-tag">${escapeHtml(t.category || "Runtime")}</span></td>
        <td><code>${escapeHtml(t.version || "Standard")}</code></td>
        <td style="max-width:280px;">${escapeHtml(t.purpose || "-")}</td>
        <td style="max-width:220px; font-size:0.78rem;">${escapeHtml(t.usage || "-")}</td>
        <td><code style="font-size:0.75rem; color:var(--primary);">${escapeHtml(t.evidence || "-")}</code></td>
        <td>${statusBadge}</td>
      `;
      tbody.appendChild(tr);
    });
  };

  if (filterInput) {
    filterInput.oninput = renderRows;
  }

  catButtons.forEach((btn) => {
    btn.onclick = () => {
      catButtons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeTechFilter = btn.getAttribute("data-tech-cat");
      renderRows();
    };
  });

  renderRows();
}

// ==========================================================
// 03. ARCHITECTURE OVERVIEW
// ==========================================================
function renderSection03Architecture(arch = {}) {
  const setTxt = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val || "-";
  };

  setTxt("archFrontend", arch.frontendArchitecture);
  setTxt("archBackend", arch.backendArchitecture);
  setTxt("archDatabase", arch.databaseArchitecture);
  setTxt("archApi", arch.apiCommunication);
  setTxt("archAuth", arch.authenticationArchitecture);
  setTxt("archAi", arch.aiIntegrationArchitecture);
  setTxt("archDataFlow", arch.dataFlowBetweenLayers);

  // Components Table
  const compTbody = document.getElementById("archComponentsBody");
  if (compTbody) {
    compTbody.innerHTML = "";
    (arch.mainComponents || []).forEach((c) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><strong>${escapeHtml(c.name)}</strong></td>
        <td style="color:var(--primary); font-weight:500;">${escapeHtml(c.role || "")}</td>
        <td>${escapeHtml(c.responsibility || "")}</td>
      `;
      compTbody.appendChild(tr);
    });
  }

  // Render Dynamic Mermaid Diagram
  renderMermaidDiagram("archMermaidContainer", arch.mermaidDiagram, "graph TD\n  UI[Client] --> Server[Backend Server]\n  Server --> DB[(Database)]");

  const btnCopy = document.getElementById("btnCopyArchMermaid");
  if (btnCopy) {
    btnCopy.onclick = () => {
      navigator.clipboard.writeText(arch.mermaidDiagram || "").then(() => showToast("Mermaid diagram code copied!"));
    };
  }
}

// ==========================================================
// 04. PROJECT STRUCTURE & INTERACTIVE EXPLORER
// ==========================================================
function renderSection04Structure(structure = {}, meta = {}) {
  const metricsEl = document.getElementById("structureMetrics");
  if (metricsEl) {
    metricsEl.textContent = `Root: ${structure.rootDirectory || "Project"} | ${meta.totalLinesOfCode || 0} Lines of Code | ${(structure.fileTree || []).length} Indexed Files`;
  }

  const treeContent = document.getElementById("folderTreeContent");
  const countEl = document.getElementById("folderTreeCount");
  const searchInput = document.getElementById("treeSearchInput");
  const hideCheckbox = document.getElementById("hideGeneratedCheckbox");

  const files = structure.fileTree || [];
  if (countEl) countEl.textContent = `${files.length} items`;

  const renderTree = () => {
    if (!treeContent) return;
    treeContent.innerHTML = "";

    const query = (searchInput ? searchInput.value : "").toLowerCase().trim();
    const hideGenerated = hideCheckbox ? hideCheckbox.checked : true;

    const visibleFiles = files.filter((f) => {
      if (hideGenerated && f.isGenerated) return false;
      if (query && !f.path.toLowerCase().includes(query)) return false;
      return true;
    });

    if (visibleFiles.length === 0) {
      treeContent.innerHTML = `<div style="padding:16px; color:var(--text-muted); font-size:0.78rem;">No files matching criteria.</div>`;
      return;
    }

    visibleFiles.forEach((file) => {
      const item = document.createElement("div");
      item.className = "tree-node-item";
      if (selectedTreeNode && selectedTreeNode.path === file.path) {
        item.classList.add("selected");
      }

      const icon = file.path.includes("/") ? "📄" : "📦";
      item.innerHTML = `
        <span class="tree-icon">${icon}</span>
        <span style="flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(file.path)}</span>
        <span style="font-size:0.68rem; opacity:0.6;">${file.lines || 0}L</span>
      `;

      item.onclick = () => {
        document.querySelectorAll(".tree-node-item").forEach((el) => el.classList.remove("selected"));
        item.classList.add("selected");
        selectedTreeNode = file;
        inspectFileNode(file);
      };

      treeContent.appendChild(item);
    });

    // Auto-select first item if nothing selected
    if (!selectedTreeNode && visibleFiles.length > 0) {
      selectedTreeNode = visibleFiles[0];
      inspectFileNode(visibleFiles[0]);
    }
  };

  if (searchInput) searchInput.oninput = renderTree;
  if (hideCheckbox) hideCheckbox.onchange = renderTree;

  renderTree();
}

function inspectFileNode(node) {
  const panel = document.getElementById("fileInspectorPanel");
  if (!panel) return;

  const rels = (node.relationships && node.relationships.length > 0)
    ? node.relationships.map((r) => `<code style="display:inline-block; font-size:0.75rem; margin:2px 4px 2px 0;">${escapeHtml(r)}</code>`).join("")
    : "<span style='color:var(--text-muted);'>No internal module dependencies detected.</span>";

  panel.innerHTML = `
    <div style="border-bottom: 1px solid var(--border); padding-bottom: 12px; margin-bottom: 16px;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <h4 style="font-size:1.1rem; color:var(--text-main); font-family:'Fira Code', monospace;">${escapeHtml(node.name)}</h4>
        <span class="badge badge-confirmed">${escapeHtml(node.fileType || "FILE")}</span>
      </div>
      <div style="font-size:0.78rem; color:var(--primary); margin-top:4px;">${escapeHtml(node.path)}</div>
    </div>

    <div class="inspector-field">
      <div class="inspector-label">Purpose</div>
      <div class="inspector-value">${escapeHtml(node.purpose || "Source module component.")}</div>
    </div>

    <div class="inspector-field">
      <div class="inspector-label">Main Responsibilities</div>
      <div class="inspector-value">${escapeHtml(node.mainResponsibilities || node.summary || "Executes application logic.")}</div>
    </div>

    <div class="inspector-field">
      <div class="inspector-label">Important Relationships &amp; Imports</div>
      <div class="inspector-value" style="margin-top:4px;">${rels}</div>
    </div>

    <div class="inspector-field" style="display:flex; gap:16px; margin-top:20px; border-top:1px solid var(--border-light); padding-top:12px;">
      <div>
        <div class="inspector-label">Lines of Code</div>
        <div style="font-size:0.95rem; font-weight:700; color:var(--text-main);">${node.lines || 0}</div>
      </div>
      <div>
        <div class="inspector-label">Category</div>
        <div style="font-size:0.95rem; font-weight:600; color:var(--primary); text-transform:capitalize;">${escapeHtml(node.category || "Source")}</div>
      </div>
    </div>
  `;
}

// ==========================================================
// 05. KEY FEATURES
// ==========================================================
function renderSection05Features(features = []) {
  const grid = document.getElementById("featuresGrid");
  const buttons = document.querySelectorAll("[data-feature-status]");

  const renderCards = () => {
    if (!grid) return;
    grid.innerHTML = "";

    const filtered = features.filter((f) => {
      if (activeFeatureFilter === "all") return true;
      return f.status === activeFeatureFilter;
    });

    if (filtered.length === 0) {
      grid.innerHTML = `<div style="grid-column: 1/-1; padding:24px; text-align:center; color:var(--text-muted);">No features found for status: "${activeFeatureFilter}".</div>`;
      return;
    }

    filtered.forEach((f) => {
      const card = document.createElement("div");
      card.className = "feature-card-item";

      const badgeClass = f.status === "Fully Implemented"
        ? "badge-implemented"
        : (f.status === "Partially Implemented" ? "badge-partial" : "badge-planned");

      const files = (f.relevantFiles || []).map((file) => `<span class="feature-tag">${escapeHtml(file)}</span>`).join("");

      card.innerHTML = `
        <div class="feature-card-header">
          <div class="feature-card-title">${escapeHtml(f.name)}</div>
          <span class="badge ${badgeClass}">${escapeHtml(f.status || "Fully Implemented")}</span>
        </div>
        <div style="font-size:0.86rem; color:var(--text-body);">${escapeHtml(f.description || "")}</div>
        <div style="font-size:0.82rem; color:var(--text-muted);"><strong style="color:var(--text-main);">Purpose:</strong> ${escapeHtml(f.purpose || "")}</div>
        <div style="font-size:0.82rem; background:var(--bg-subtle); padding:8px; border-radius:var(--radius-sm); border-left:3px solid var(--primary);">
          <strong style="color:var(--primary);">How it works:</strong> ${escapeHtml(f.howItWorks || "")}
        </div>
        ${f.relatedRoutes ? `<div style="font-size:0.78rem;"><strong>Routes:</strong> <code>${escapeHtml(f.relatedRoutes)}</code></div>` : ""}
        ${files ? `<div class="feature-tag-list">${files}</div>` : ""}
      `;
      grid.appendChild(card);
    });
  };

  buttons.forEach((btn) => {
    btn.onclick = () => {
      buttons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeFeatureFilter = btn.getAttribute("data-feature-status");
      renderCards();
    };
  });

  renderCards();
}

// ==========================================================
// 06. DEPENDENCIES AND PACKAGES
// ==========================================================
function renderSection06Dependencies(deps = {}) {
  const pillsEl = document.getElementById("manifestPills");
  if (pillsEl) {
    pillsEl.innerHTML = (deps.manifestFiles || []).map((m) => `<span class="badge badge-confirmed">${escapeHtml(m)}</span>`).join("");
  }

  // Alerts
  const alertsEl = document.getElementById("dependencyAlerts");
  if (alertsEl) {
    alertsEl.innerHTML = "";
    if (deps.unusedDependencies && deps.unusedDependencies.length > 0) {
      const unusedNames = deps.unusedDependencies.map((u) => u.name).join(", ");
      alertsEl.innerHTML += `
        <div class="alert-box alert-warning">
          <div>⚠️</div>
          <div>
            <strong>Potentially Unused Dependencies Detected (${deps.unusedDependencies.length}):</strong>
            ${escapeHtml(unusedNames)}. These packages are listed in manifests but not imported in indexed source files.
          </div>
        </div>
      `;
    }
    if (deps.missingDependencies && deps.missingDependencies.length > 0) {
      alertsEl.innerHTML += `
        <div class="alert-box alert-danger">
          <div>🚫</div>
          <div>
            <strong>Missing Manifest Declarations (${deps.missingDependencies.length}):</strong>
            ${escapeHtml(deps.missingDependencies.map((m) => m.name).join(", "))} are imported in source code but missing from manifests.
          </div>
        </div>
      `;
    }
  }

  // Dependencies Table
  const tbody = document.getElementById("dependenciesTableBody");
  if (tbody) {
    tbody.innerHTML = "";
    const list = [
      ...(deps.directDependencies || []).map((d) => ({ ...d, type: "Direct" })),
      ...(deps.devDependencies || []).map((d) => ({ ...d, type: "Dev / Tooling" })),
    ];

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;">No dependencies declared in manifests.</td></tr>`;
      return;
    }

    list.forEach((d) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td><strong>${escapeHtml(d.name)}</strong></td>
        <td><code>${escapeHtml(d.version || "Latest")}</code></td>
        <td style="max-width:280px;">${escapeHtml(d.purpose || "-")}</td>
        <td><span class="feature-tag">${escapeHtml(d.category || "Runtime")}</span></td>
        <td style="font-size:0.78rem; max-width:220px;">${escapeHtml(d.whereUsed || "Manifest")}</td>
        <td><span class="badge ${d.type === 'Direct' ? 'badge-confirmed' : 'badge-inferred'}">${d.type}</span></td>
      `;
      tbody.appendChild(tr);
    });
  }
}

// ==========================================================
// 07. ENTRY POINTS
// ==========================================================
function renderSection07EntryPoints(entryPoints = []) {
  const grid = document.getElementById("entryPointsGrid");
  if (!grid) return;
  grid.innerHTML = "";

  entryPoints.forEach((ep) => {
    const card = document.createElement("div");
    card.className = "card";

    const imports = (ep.mainImports || []).map((i) => `<span class="feature-tag">${escapeHtml(i)}</span>`).join("");
    const connected = (ep.connectedModules || []).map((c) => `<code style="font-size:0.75rem;">${escapeHtml(c)}</code>`).join(", ");

    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <code style="font-size:0.95rem; font-weight:700; color:var(--purple);">${escapeHtml(ep.file)}</code>
        <span class="badge badge-confirmed">Entry Point</span>
      </div>
      <div style="font-size:0.86rem; color:var(--text-body); margin-bottom:12px;">${escapeHtml(ep.purpose)}</div>
      
      <div class="inspector-label" style="color:var(--primary);">Startup Process</div>
      <div style="font-size:0.82rem; background:var(--bg-subtle); padding:10px; border-radius:var(--radius-sm); margin:4px 0 10px 0; white-space:pre-line;">${escapeHtml(ep.startupProcess || "")}</div>

      <div class="inspector-label" style="color:var(--text-muted);">Main Imports</div>
      <div class="feature-tag-list" style="margin-bottom:10px;">${imports || "-"}</div>

      <div class="inspector-label" style="color:var(--text-muted);">Execution Flow</div>
      <div style="font-size:0.82rem; color:var(--text-body);">${escapeHtml(ep.executionFlow || "")}</div>
    `;
    grid.appendChild(card);
  });
}

// ==========================================================
// 08. CORE MODULES
// ==========================================================
function renderSection08CoreModules(modules = []) {
  const container = document.getElementById("coreModulesList");
  if (!container) return;
  container.innerHTML = "";

  modules.forEach((mod) => {
    const card = document.createElement("div");
    card.className = "card";

    const funcs = (mod.importantFunctions || []).map((fn) => `<code style="font-size:0.75rem; margin-right:4px;">${escapeHtml(fn)}</code>`).join(" ");
    const related = (mod.relatedModules || []).map((r) => `<span class="feature-tag">${escapeHtml(r)}</span>`).join("");

    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
        <div>
          <h4 style="font-size:1.05rem; font-weight:700; color:var(--text-main); margin-bottom:2px;">${escapeHtml(mod.name)}</h4>
          <code style="font-size:0.78rem; color:var(--primary);">${escapeHtml(mod.file || "")}</code>
        </div>
        <span class="badge badge-inferred">Core Module</span>
      </div>

      <div style="font-size:0.88rem; color:var(--text-body); margin-bottom:10px;">${escapeHtml(mod.responsibility || "")}</div>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:12px; font-size:0.82rem;">
        <div>
          <strong style="color:var(--text-muted); text-transform:uppercase; font-size:0.72rem;">Important Functions:</strong>
          <div style="margin-top:4px;">${funcs || "Module routines"}</div>
        </div>
        <div>
          <strong style="color:var(--text-muted); text-transform:uppercase; font-size:0.72rem;">Role in Architecture:</strong>
          <div style="margin-top:4px; color:var(--text-body);">${escapeHtml(mod.role || "-")}</div>
        </div>
      </div>

      ${related ? `<div style="margin-top:10px; border-top:1px solid var(--border-light); padding-top:8px;"><strong style="font-size:0.72rem; color:var(--text-muted); text-transform:uppercase;">Connected Modules:</strong> <div class="feature-tag-list">${related}</div></div>` : ""}
    `;
    container.appendChild(card);
  });
}

// ==========================================================
// 09. API ENDPOINTS
// ==========================================================
function renderSection09ApiEndpoints(endpoints = []) {
  const tbody = document.getElementById("apiEndpointsTableBody");
  const buttons = document.querySelectorAll("[data-endpoint-group]");

  const renderRows = () => {
    if (!tbody) return;
    tbody.innerHTML = "";

    const filtered = endpoints.filter((ep) => {
      if (activeEndpointFilter === "all") return true;
      return ep.featureGroup === activeEndpointFilter;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:20px; color:var(--text-muted);">No endpoints matching group "${activeEndpointFilter}".</td></tr>`;
      return;
    }

    filtered.forEach((ep) => {
      const tr = document.createElement("tr");
      const methodClass = `badge-${(ep.method || "GET").toLowerCase()}`;

      tr.innerHTML = `
        <td><span class="badge ${methodClass}">${escapeHtml(ep.method)}</span></td>
        <td><code>${escapeHtml(ep.endpoint)}</code></td>
        <td style="max-width:240px;">${escapeHtml(ep.purpose || "-")}</td>
        <td style="font-size:0.78rem;">${escapeHtml(ep.controller || "-")}</td>
        <td><span class="badge ${ep.authentication === 'Required' ? 'badge-critical' : 'badge-confirmed'}">${escapeHtml(ep.authentication || 'Public')}</span></td>
        <td style="font-size:0.78rem;"><code>${escapeHtml(ep.request || "-")}</code></td>
        <td style="font-size:0.78rem;"><code>${escapeHtml(ep.response || "-")}</code></td>
        <td><code style="font-size:0.75rem; color:var(--primary);">${escapeHtml(ep.source || "-")}</code></td>
      `;
      tbody.appendChild(tr);
    });
  };

  buttons.forEach((btn) => {
    btn.onclick = () => {
      buttons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeEndpointFilter = btn.getAttribute("data-endpoint-group");
      renderRows();
    };
  });

  renderRows();
}

// ==========================================================
// 10. DATABASE OVERVIEW
// ==========================================================
function renderSection10Database(db = {}) {
  const descEl = document.getElementById("dbTechDescription");
  if (descEl) descEl.textContent = db.overview || `${db.technology || "File & Vector Storage"} persistence pattern.`;

  const interEl = document.getElementById("dbInteraction");
  if (interEl) interEl.textContent = db.interactionExplanation || "Modules read and persist entities via structured controller routines.";

  // Schema Models
  const modelsList = document.getElementById("dbModelsList");
  if (modelsList) {
    modelsList.innerHTML = "";
    (db.models || []).forEach((m) => {
      const card = document.createElement("div");
      card.style.cssText = "background:var(--bg-subtle); padding:10px 14px; border-radius:var(--radius-sm); border-left:3px solid var(--teal);";

      const fields = (m.fields || []).map((f) => `<span style="font-size:0.75rem; margin-right:8px;"><code>${escapeHtml(f.name)}</code>: <span style="color:var(--text-muted);">${escapeHtml(f.type)}</span></span>`).join(" ");

      card.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <strong>${escapeHtml(m.name)}</strong>
          <span class="badge badge-inferred">${escapeHtml(m.type || "Collection")}</span>
        </div>
        <div style="font-size:0.8rem; margin:6px 0;">${fields}</div>
        <div style="font-size:0.76rem; color:var(--text-muted);">PK: <code>${escapeHtml(m.primaryKey || "id")}</code> | ${escapeHtml(m.relationships || "")}</div>
      `;
      modelsList.appendChild(card);
    });
  }

  // Render ER Diagram
  renderMermaidDiagram("dbMermaidContainer", db.mermaidDiagram, "erDiagram\n  ENTITY {\n    string id PK\n    string name\n  }");

  const btnCopy = document.getElementById("btnCopyDbMermaid");
  if (btnCopy) {
    btnCopy.onclick = () => {
      navigator.clipboard.writeText(db.mermaidDiagram || "").then(() => showToast("Mermaid ER code copied!"));
    };
  }
}

// ==========================================================
// 11. APPLICATION WORKFLOW
// ==========================================================
function renderSection11Workflow(wf = {}) {
  const stepsList = document.getElementById("workflowStepsList");
  if (stepsList) {
    stepsList.innerHTML = "";
    const steps = (typeof wf === "object" && Array.isArray(wf?.steps))
      ? wf.steps
      : (Array.isArray(wf) ? wf : [
        { step: 1, title: "Application Startup & Bootstrap", actor: "System", description: typeof wf === "string" ? wf : "Loads environment configuration and initializes server listening socket." },
        { step: 2, title: "User Interaction & Request Ingestion", actor: "User / Client", description: "Client triggers action or dispatches HTTP REST request." },
        { step: 3, title: "Request Routing & Validation", actor: "Backend Server", description: "Router dispatches to appropriate controller and validates parameters." },
        { step: 4, title: "Core Business Processing", actor: "Core Modules", description: "Business logic and AST or RAG analysis are evaluated." },
        { step: 5, title: "Persistence & Model Interaction", actor: "Database / Store", description: "Queries state, embeddings, or commits updates." },
        { step: 6, title: "Response Synthesis & Delivery", actor: "Client", description: "Structured JSON response payload is rendered to the user." },
      ]);

    steps.forEach((st, idx) => {
      const item = document.createElement("div");
      item.className = "numbered-step-item";
      item.innerHTML = `
        <div class="step-circle">${st.step || (idx + 1)}</div>
        <div class="step-details">
          <div class="step-header">
            <span class="step-name">${escapeHtml(st.title || `Stage ${st.step || (idx + 1)}`)}</span>
            <span class="step-actor">${escapeHtml(st.actor || "System")}</span>
          </div>
          <div style="font-size:0.86rem; color:var(--text-body); line-height:1.5;">${escapeHtml(st.description || st.simpleDescription || "")}</div>
        </div>
      `;
      stepsList.appendChild(item);
    });
  }

  // Render Workflow Sequence Diagram
  const diagram = (typeof wf === "object" && wf?.mermaidDiagram) ? wf.mermaidDiagram : null;
  renderMermaidDiagram("wfMermaidContainer", diagram, "sequenceDiagram\n  autonumber\n  actor User as Developer / User\n  participant Client as Frontend Interface\n  participant Server as Backend Server\n  participant Core as Core Business Logic\n  participant DB as Database / Vector Store\n  User->>Client: Interacts with Interface\n  Client->>Server: HTTP Request\n  Server->>Core: Dispatch Handler\n  Core->>DB: Query / Persist\n  DB-->>Core: Results\n  Core-->>Server: Payload\n  Server-->>Client: JSON Response\n  Client-->>User: Render Visuals");

  const btnCopy = document.getElementById("btnCopyWfMermaid");
  if (btnCopy) {
    btnCopy.onclick = () => {
      const codeToCopy = (typeof wf === "object" && wf?.mermaidDiagram) ? wf.mermaidDiagram : "sequenceDiagram\n  User->>Server: Request\n  Server-->>User: Response";
      navigator.clipboard.writeText(codeToCopy).then(() => showToast("Workflow Mermaid code copied!"));
    };
  }
}

// ==========================================================
// 12. AUTHENTICATION AND SECURITY
// ==========================================================
function renderSection12Security(sec = {}) {
  const tbody = document.getElementById("securityTableBody");
  if (!tbody) return;
  tbody.innerHTML = "";

  (sec.mechanisms || []).forEach((m) => {
    const tr = document.createElement("tr");
    const badgeClass = m.status === "Implemented"
      ? "badge-implemented"
      : (m.status === "Partially Implemented" ? "badge-partial" : "badge-unknown");

    const files = (m.relatedFiles || []).map((f) => `<code style="font-size:0.75rem;">${escapeHtml(f)}</code>`).join(", ");

    tr.innerHTML = `
      <td><strong>${escapeHtml(m.mechanism)}</strong></td>
      <td><span class="badge ${badgeClass}">${escapeHtml(m.status || "Not Implemented")}</span></td>
      <td>${files || "-"}</td>
      <td style="max-width:280px; font-size:0.82rem;">${escapeHtml(m.howItWorks || "-")}</td>
      <td style="max-width:280px; font-size:0.82rem; color:var(--rose);">${escapeHtml(m.securityConcerns || "None noted.")}</td>
    `;
    tbody.appendChild(tr);
  });
}

// ==========================================================
// 13. EXTERNAL INTEGRATIONS
// ==========================================================
function renderSection13Integrations(integrations = []) {
  const grid = document.getElementById("integrationsGrid");
  if (!grid) return;
  grid.innerHTML = "";

  integrations.forEach((item) => {
    const card = document.createElement("div");
    card.className = "card";

    const pkgs = (item.relatedPackages || []).map((p) => `<span class="feature-tag">${escapeHtml(p)}</span>`).join(" ");
    const envs = (item.envVariables || []).map((e) => `<code style="font-size:0.75rem; margin-right:4px;">${escapeHtml(e)}</code>`).join(" ");

    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:8px;">
        <h4 style="font-size:1.05rem; font-weight:700; color:var(--text-main);">${escapeHtml(item.service)}</h4>
        <span class="badge badge-confirmed">${escapeHtml(item.integrationType || "REST API")}</span>
      </div>
      <div style="font-size:0.86rem; color:var(--text-body); margin-bottom:10px;">${escapeHtml(item.purpose)}</div>
      
      <div class="inspector-label" style="color:var(--text-muted);">Environment Config</div>
      <div style="margin:4px 0 10px 0;">${envs || "<span style='color:var(--text-muted); font-size:0.8rem;'>None required</span>"}</div>

      <div class="inspector-label" style="color:var(--text-muted);">Connection Status</div>
      <div style="font-size:0.82rem; color:var(--success); font-weight:600;">${escapeHtml(item.connectionStatus || "Configured")}</div>
    `;
    grid.appendChild(card);
  });
}

// ==========================================================
// 14. SETUP AND INSTALLATION
// ==========================================================
function renderSection14Setup(setup = {}) {
  const prereqsEl = document.getElementById("setupPrereqs");
  if (prereqsEl) {
    prereqsEl.innerHTML = "";
    (setup.prerequisites || ["Node.js 18+ or Python 3.10+", "Git command-line"]).forEach((p) => {
      const li = document.createElement("li");
      li.textContent = p;
      prereqsEl.appendChild(li);
    });
  }

  const envsEl = document.getElementById("setupEnvVars");
  if (envsEl) {
    envsEl.innerHTML = "";
    (setup.environmentVariables || []).forEach((v) => {
      const item = document.createElement("div");
      item.style.cssText = "font-size:0.8rem; display:flex; justify-content:space-between; background:var(--bg-subtle); padding:4px 8px; border-radius:var(--radius-sm);";
      item.innerHTML = `<code>${escapeHtml(v.name)}</code> <span style="color:var(--text-muted);">${escapeHtml(v.description || "")}</span>`;
      envsEl.appendChild(item);
    });
  }

  const setCmd = (id, list) => {
    const el = document.getElementById(id);
    if (el && list && list.length > 0) el.textContent = list.join(" && ");
  };

  setCmd("cmdInstall", setup.installCommands);
  setCmd("cmdDev", setup.devCommands);
  setCmd("cmdBuild", setup.buildCommands);
  setCmd("cmdTest", setup.testCommands);
}

// Global copy helper for command boxes
window.copyText = function (elemId) {
  const el = document.getElementById(elemId);
  if (el) {
    navigator.clipboard.writeText(el.textContent.trim()).then(() => showToast("Command copied to clipboard!"));
  }
};

// ==========================================================
// 15. IMPORTANT OBSERVATIONS AND POTENTIAL ISSUES
// ==========================================================
function renderSection15Observations(observations = []) {
  const container = document.getElementById("observationsList");
  const buttons = document.querySelectorAll("[data-issue-sev]");

  const renderList = () => {
    if (!container) return;
    container.innerHTML = "";

    const filtered = observations.filter((obs) => {
      if (activeIssueFilter === "all") return true;
      return obs.severity === activeIssueFilter;
    });

    if (filtered.length === 0) {
      container.innerHTML = `<div style="padding:24px; text-align:center; color:var(--text-muted);">No observations found for severity "${activeIssueFilter}".</div>`;
      return;
    }

    filtered.forEach((obs) => {
      const card = document.createElement("div");
      const sevLower = (obs.severity || "medium").toLowerCase();
      card.className = `issue-card sev-${sevLower}`;

      const badgeClass = `badge-${sevLower}`;

      card.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:6px;">
          <h4 style="font-size:0.98rem; font-weight:700; color:var(--text-main);">${escapeHtml(obs.title)}</h4>
          <span class="badge ${badgeClass}">${escapeHtml(obs.severity)}</span>
        </div>
        <div style="font-size:0.86rem; color:var(--text-body); margin-bottom:8px;">${escapeHtml(obs.description)}</div>
        
        <div style="font-size:0.8rem; color:var(--text-muted); margin-bottom:6px;">
          <strong>Evidence:</strong> ${escapeHtml(obs.evidence || "")} | <strong>Affected File:</strong> <code>${escapeHtml(obs.affectedFile || "-")}</code>
        </div>

        <div style="font-size:0.82rem; background:var(--bg-subtle); padding:8px 12px; border-radius:var(--radius-sm); border-left:3px solid var(--primary); margin-top:8px;">
          <strong style="color:var(--primary);">Suggested Solution:</strong> ${escapeHtml(obs.suggestedSolution || "")}
        </div>
      `;
      container.appendChild(card);
    });
  };

  buttons.forEach((btn) => {
    btn.onclick = () => {
      buttons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeIssueFilter = btn.getAttribute("data-issue-sev");
      renderList();
    };
  });

  renderList();
}

// ==========================================================
// MERMAID DIAGRAM RENDERER
// ==========================================================
async function renderMermaidDiagram(containerId, code, fallbackCode) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const validCode = (code && code.trim().length > 10) ? code : fallbackCode;
  const uniqueId = `mermaid_${containerId}_${Date.now()}`;

  try {
    if (typeof mermaid !== "undefined") {
      const { svg } = await mermaid.render(uniqueId, validCode);
      container.innerHTML = svg;
    } else {
      container.innerHTML = `<pre style="font-family:'Fira Code'; font-size:0.75rem; text-align:left;">${escapeHtml(validCode)}</pre>`;
    }
  } catch (err) {
    console.warn(`Mermaid render failed for ${containerId}:`, err);
    container.innerHTML = `<pre style="font-family:'Fira Code'; font-size:0.75rem; text-align:left; color:var(--text-muted);">${escapeHtml(validCode)}</pre>`;
  }
}

// ==========================================================
// EXPORT FULL 15-SECTION MARKDOWN SUMMARY
// ==========================================================
function copyFullMarkdownSummary() {
  if (!currentSummary) {
    showToast("No summary loaded to export!");
    return;
  }

  const s = currentSummary;
  const ov = s.overview || {};
  const arch = s.architecture || {};
  const db = s.databaseOverview || {};

  let md = `# Repository Technical Summary: ${s.repository || 'Active Repository'}\n\n`;

  // 01
  md += `## 01. Project Overview\n` +
    `**Project Name:** ${ov.projectName || ''}\n` +
    `**Category:** ${ov.projectCategory || ''}\n\n` +
    `### Simple Explanation\n${ov.simpleExplanation || ''}\n\n` +
    `### Technical Explanation\n${ov.technicalExplanation || ov.projectDescription || ''}\n\n` +
    `**Main Purpose:** ${ov.mainPurpose || ''}\n\n` +
    `**Problem Statement:** ${ov.problemStatement || ''}\n\n`;

  // 02
  md += `## 02. Technology Stack\n`;
  (s.technologyStack || []).forEach((t) => {
    md += `- **${t.technology}** (${t.category}): ${t.purpose} [Status: ${t.status}]\n`;
  });
  md += `\n`;

  // 03
  md += `## 03. Architecture Overview\n` +
    `- **Frontend:** ${arch.frontendArchitecture || '-'}\n` +
    `- **Backend:** ${arch.backendArchitecture || '-'}\n` +
    `- **Database:** ${arch.databaseArchitecture || '-'}\n` +
    `- **API:** ${arch.apiCommunication || '-'}\n\n`;

  // 05
  md += `## 05. Key Features\n`;
  (s.keyFeatures || []).forEach((f) => {
    md += `### ${f.name} [${f.status || 'Fully Implemented'}]\n${f.description}\n*How it works:* ${f.howItWorks}\n\n`;
  });

  // 07
  md += `## 07. Entry Points\n`;
  (s.entryPoints || []).forEach((e) => {
    md += `- \`${e.file}\`: ${e.purpose}\n`;
  });
  md += `\n`;

  // 09
  md += `## 09. API Endpoints\n`;
  (s.apiEndpoints || []).forEach((ep) => {
    md += `- \`${ep.method} ${ep.endpoint}\`: ${ep.purpose} (Source: ${ep.source})\n`;
  });
  md += `\n`;

  // 14
  md += `## 14. Setup and Installation\n` +
    `\`\`\`bash\n` +
    `${(s.setupInstallation?.installCommands || ['npm install']).join('\n')}\n` +
    `${(s.setupInstallation?.devCommands || ['npm start']).join('\n')}\n` +
    `\`\`\`\n\n`;

  // 15
  md += `## 15. Important Observations and Potential Issues\n`;
  (s.importantObservations || []).forEach((obs) => {
    md += `- **[${obs.severity}] ${obs.title}**: ${obs.description} (Solution: ${obs.suggestedSolution})\n`;
  });

  navigator.clipboard.writeText(md).then(() => {
    showToast("Full 15-Section Markdown Summary copied to clipboard!");
  });
}

// QuickNav scroll spy
function initQuickNav() {
  const navPills = document.querySelectorAll(".quicknav-pill");
  const sections = document.querySelectorAll(".summary-section");

  window.addEventListener("scroll", () => {
    let currentId = "";
    sections.forEach((sec) => {
      const top = sec.offsetTop - 140;
      if (window.scrollY >= top) {
        currentId = sec.getAttribute("id");
      }
    });

    navPills.forEach((pill) => {
      const target = pill.getAttribute("href").replace("#", "");
      if (target === currentId) {
        pill.classList.add("active");
      } else {
        pill.classList.remove("active");
      }
    });
  });
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Initial fetch on page load
fetchRepoSummary(false);
