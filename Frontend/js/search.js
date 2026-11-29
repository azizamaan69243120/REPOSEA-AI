// ==========================================================
// UNIFIED CODE SEARCH & COMPLETION (PPC) CONTROLLER
// ==========================================================

// Mode Switcher Elements
const modeBtnComplete = document.getElementById("modeBtnComplete");
const modeBtnSearch = document.getElementById("modeBtnSearch");
const unifiedCompleteSection = document.getElementById("unifiedCompleteSection");
const unifiedSearchSection = document.getElementById("unifiedSearchSection");

// Code Completion Elements
const completionInput = document.getElementById("completionInput");
const completeBtn = document.getElementById("completeBtn");
const inspectProposalsBtn = document.getElementById("inspectProposalsBtn");
const resultsWrapper = document.getElementById("resultsWrapper");
const generatedCodeContent = document.getElementById("generatedCodeContent");
const proposalsList = document.getElementById("proposalsList");
const composedPromptBox = document.getElementById("composedPromptBox");

const stepCard1 = document.getElementById("stepCard1");
const stepCard2 = document.getElementById("stepCard2");
const stepCard3 = document.getElementById("stepCard3");
const stepMetric1 = document.getElementById("stepMetric1");
const stepMetric2 = document.getElementById("stepMetric2");
const stepMetric3 = document.getElementById("stepMetric3");

const statDiscovered = document.getElementById("statDiscovered");
const statSelected = document.getElementById("statSelected");
const statFiltered = document.getElementById("statFiltered");
const statRate = document.getElementById("statRate");

const filterAllCount = document.getElementById("filterAllCount");
const filterSelectedCount = document.getElementById("filterSelectedCount");
const filterFilteredCount = document.getElementById("filterFilteredCount");
const ppcTabCount = document.getElementById("ppcTabCount");

const aiModelBadge = document.getElementById("aiModelBadge");
const aiDurationBadge = document.getElementById("aiDurationBadge");

// Semantic Search Elements
const semanticQueryInput = document.getElementById("semanticQueryInput");
const semanticSearchBtn = document.getElementById("semanticSearchBtn");
const semanticResultsSection = document.getElementById("semanticResultsSection");
const semanticResultsList = document.getElementById("semanticResultsList");
const semanticQueryDisplay = document.getElementById("semanticQueryDisplay");
const semanticMatchesCount = document.getElementById("semanticMatchesCount");
const semanticEmptyState = document.getElementById("semanticEmptyState");

const chatRepoName = document.getElementById("chatRepoName");
const chatRepoFiles = document.getElementById("chatRepoFiles");

let currentProposalsData = [];
let currentFilter = "all";
let rawComposedPrompt = "";
let currentUnifiedMode = "complete";

// ==========================================================
// 1. ACTIVE REPO BANNER SYNCHRONIZATION
// ==========================================================
function renderChatRepoBanner(data) {
  if (!data) return;
  const displayName = data.name || (data.githubURL || data.url ? (data.githubURL || data.url).split("/").slice(-2).join("/") : "Active Codebase");
  if (chatRepoName) chatRepoName.textContent = displayName;
  if (chatRepoFiles) {
    chatRepoFiles.textContent = `${data.filesCount || 0} indexed files`;
    chatRepoFiles.style.display = "inline-block";
  }
}

if (window.activeRepoData) {
  renderChatRepoBanner(window.activeRepoData);
}

window.addEventListener("activeRepoLoaded", (e) => {
  renderChatRepoBanner(e.detail);
});

async function ensureRepoBanner() {
  try {
    const res = await fetch(`${API_BASE}/api/active-repo`);
    if (res.ok) {
      const data = await res.json();
      window.activeRepoData = data;
      renderChatRepoBanner(data);
    }
  } catch {}
}
ensureRepoBanner();

window.addEventListener("repoSwitched", (e) => {
  const switched = e.detail;
  if (switched) {
    renderChatRepoBanner(switched);
    showToast(`Active project switched to ${switched.name}`);
  }
});

// ==========================================================
// 2. UNIFIED MODE SWITCHER (COMPLETE vs SEARCH)
// ==========================================================
window.switchUnifiedMode = function(mode) {
  currentUnifiedMode = mode;
  const isComplete = mode === "complete";

  if (modeBtnComplete) modeBtnComplete.classList.toggle("active", isComplete);
  if (modeBtnSearch) modeBtnSearch.classList.toggle("active", !isComplete);

  if (unifiedCompleteSection) unifiedCompleteSection.style.display = isComplete ? "block" : "none";
  if (unifiedSearchSection) unifiedSearchSection.style.display = isComplete ? "none" : "block";

  // Update URL query string without reloading page
  const url = new URL(window.location);
  url.searchParams.set("mode", mode);
  window.history.replaceState({}, "", url);
};

// Check initial mode from URL
(function initModeFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get("mode");
  if (modeParam === "search") {
    switchUnifiedMode("search");
  } else {
    switchUnifiedMode("complete");
  }
})();

// Bridge: Complete Code directly from Search Query
window.completeFromCurrentSearch = function() {
  const q = semanticQueryInput ? semanticQueryInput.value.trim() : "";
  if (!q) return;
  switchUnifiedMode("complete");
  if (completionInput) completionInput.value = q;
  runCodeCompletion();
};

window.completeWithSnippet = function(fileName, summary) {
  switchUnifiedMode("complete");
  const prompt = `Complete the implementation related to ${fileName}: ${summary}`;
  if (completionInput) completionInput.value = prompt;
  runCodeCompletion();
};

// ==========================================================
// 3. CODE COMPLETION (PPC ARCHITECTURE) LOGIC
// ==========================================================
window.runCompletionPreset = function (text) {
  if (!completionInput) return;
  completionInput.value = text;
  runCodeCompletion();
};

window.switchResultTab = function (tabId) {
  const tabs = document.querySelectorAll(".ppc-tab-btn");
  tabs.forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-tab") === tabId);
  });

  const panes = document.querySelectorAll(".ppc-tab-pane");
  panes.forEach((p) => {
    p.style.display = p.id === tabId ? "block" : "none";
  });
};

function updateStepper(stage, status, metricText = "") {
  if (stage === 1 && stepCard1) {
    stepCard1.className = `ppc-step-card ${status}`;
    if (metricText && stepMetric1) stepMetric1.textContent = metricText;
  } else if (stage === 2 && stepCard2) {
    stepCard2.className = `ppc-step-card ${status}`;
    if (metricText && stepMetric2) stepMetric2.textContent = metricText;
  } else if (stage === 3 && stepCard3) {
    stepCard3.className = `ppc-step-card ${status}`;
    if (metricText && stepMetric3) stepMetric3.textContent = metricText;
  }
}

function resetStepper() {
  if (stepCard1) stepCard1.className = "ppc-step-card";
  if (stepCard2) stepCard2.className = "ppc-step-card";
  if (stepCard3) stepCard3.className = "ppc-step-card";
  if (stepMetric1) stepMetric1.textContent = "Scanning files...";
  if (stepMetric2) stepMetric2.textContent = "Classifying utility...";
  if (stepMetric3) stepMetric3.textContent = "Synthesizing code...";
}

async function runCodeCompletion() {
  const query = completionInput ? completionInput.value.trim() : "";
  if (!query) {
    showToast("Please enter a feature or code description to complete.");
    return;
  }

  if (completeBtn) {
    completeBtn.disabled = true;
    completeBtn.innerHTML = `<div class="spinner" style="border-top-color:#fff;"></div> Running PPC Pipeline...`;
  }
  if (inspectProposalsBtn) inspectProposalsBtn.disabled = true;

  resetStepper();
  updateStepper(1, "active", "Retrieving candidate sections...");
  if (resultsWrapper) resultsWrapper.style.display = "block";

  try {
    const res = await fetch(`${API_BASE}/api/code-complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });

    const data = await res.json();
    if (!res.ok) {
      const detailMsg = data.details ? `${data.error}: ${data.details}` : (data.error || "Code completion failed.");
      throw new Error(detailMsg);
    }

    renderCompletionSuccess(data);
    showToast("Code completion generated successfully!");
  } catch (err) {
    console.error("Error in runCodeCompletion:", err);
    updateStepper(1, "completed", "Done");
    updateStepper(2, "completed", "Done");
    updateStepper(3, "completed", "Fallback Ready");
    if (generatedCodeContent) {
      generatedCodeContent.innerHTML = `
        <div style="color: #b91c1c; padding: 18px; border: 1px solid #fecdd3; border-radius: 8px; background: #fff1f2;">
          <h4 style="margin-bottom: 8px; font-weight: 700;">Generation Notice</h4>
          <p style="margin-bottom: 8px; font-size: 0.9rem;">${escapeHtml(err.message)}</p>
          <p style="font-size: 0.82rem; color: #64748b; margin-bottom: 12px;">
            Please ensure the active repository is indexed with files and network/API access is available.
          </p>
          <button class="btn btn-emerald btn-sm" onclick="runCodeCompletion()">Retry Completion ↻</button>
        </div>
      `;
    }
    showToast("Notice: " + err.message);
  } finally {
    if (completeBtn) {
      completeBtn.disabled = false;
      completeBtn.innerHTML = `Complete Code with PPC ⚡`;
    }
    if (inspectProposalsBtn) inspectProposalsBtn.disabled = false;
  }
}

async function inspectProposalsOnly() {
  const query = completionInput ? completionInput.value.trim() : "";
  if (!query) {
    showToast("Please enter a query to inspect proposals.");
    return;
  }

  if (inspectProposalsBtn) {
    inspectProposalsBtn.disabled = true;
    inspectProposalsBtn.innerHTML = `<div class="spinner" style="border-top-color:var(--text-main);"></div> Evaluating...`;
  }

  resetStepper();
  updateStepper(1, "active", "Scanning candidates...");
  if (resultsWrapper) resultsWrapper.style.display = "block";

  try {
    const res = await fetch(`${API_BASE}/api/classify-proposals`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Failed to classify proposals.");
    }

    const ppc = data.classification || {};
    updateStepper(1, "completed", `${data.proposals?.length || 0} candidates discovered`);
    updateStepper(2, "completed", `${ppc.selectedCount || 0} selected (${ppc.acceptanceRate || 0}%)`);
    updateStepper(3, "", "Skipped (Inspection Mode)");

    if (statDiscovered) statDiscovered.textContent = ppc.evaluatedCount || 0;
    if (statSelected) statSelected.textContent = ppc.selectedCount || 0;
    if (statFiltered) statFiltered.textContent = ppc.filteredCount || 0;
    if (statRate) statRate.textContent = `${ppc.acceptanceRate || 0}%`;

    currentProposalsData = ppc.allEvaluated || [];
    renderProposals(currentProposalsData);

    if (generatedCodeContent) {
      generatedCodeContent.innerHTML = `
        <div style="padding: 20px; background: var(--bg-subtle); border-radius: 8px; text-align: center;">
          <h4 style="color: var(--text-main); margin-bottom: 8px;">Inspection Mode Completed</h4>
          <p style="color: var(--text-muted); font-size: 0.88rem; max-width: 600px; margin: 0 auto 14px auto;">
            The Prompt Proposal Classifier evaluated <strong>${ppc.evaluatedCount} candidate sections</strong> and selected <strong>${ppc.selectedCount} high-utility sections</strong>.
          </p>
          <button class="btn btn-emerald" onclick="runCodeCompletion()">
            Now Generate Complete Code with Gemini ⚡
          </button>
        </div>
      `;
    }

    switchResultTab("ppcTab");
    showToast(`PPC evaluated ${ppc.evaluatedCount} candidates.`);
  } catch (err) {
    showToast(err.message);
  } finally {
    if (inspectProposalsBtn) {
      inspectProposalsBtn.disabled = false;
      inspectProposalsBtn.innerHTML = `Inspect Proposals Only 🔍`;
    }
  }
}

function renderCompletionSuccess(data) {
  const ppc = data.ppcClassification || {};
  const proposals = ppc.allEvaluated || data.proposals || [];

  updateStepper(1, "completed", `${proposals.length} discovered`);
  updateStepper(2, "completed", `${ppc.selectedCount || 0} selected (${ppc.acceptanceRate || 0}%)`);
  updateStepper(3, "completed", `${data.modelUsed || "Gemini"} synthesized`);

  if (statDiscovered) statDiscovered.textContent = ppc.evaluatedCount || proposals.length;
  if (statSelected) statSelected.textContent = ppc.selectedCount || 0;
  if (statFiltered) statFiltered.textContent = ppc.filteredCount || 0;
  if (statRate) statRate.textContent = `${ppc.acceptanceRate || 0}%`;

  if (aiModelBadge) aiModelBadge.textContent = data.modelUsed || "Gemini";
  if (aiDurationBadge) aiDurationBadge.textContent = `${((data.durationMs || 1000) / 1000).toFixed(1)}s`;

  if (generatedCodeContent) {
    const rawMarkdown = data.generatedCode || "No code generated.";
    const renderedHtml = marked.parse(rawMarkdown);
    generatedCodeContent.innerHTML = renderedHtml;

    generatedCodeContent.querySelectorAll("pre").forEach((preEl) => {
      const codeEl = preEl.querySelector("code");
      if (codeEl) {
        hljs.highlightElement(codeEl);
      }

      const actionBar = document.createElement("div");
      actionBar.className = "code-block-action-bar";
      actionBar.innerHTML = `
        <span>Code Block</span>
        <button class="code-copy-btn" type="button">Copy Code</button>
      `;

      const copyBtn = actionBar.querySelector(".code-copy-btn");
      copyBtn.addEventListener("click", () => {
        const textToCopy = codeEl ? codeEl.innerText : preEl.innerText;
        navigator.clipboard.writeText(textToCopy).then(() => {
          copyBtn.textContent = "Copied!";
          setTimeout(() => (copyBtn.textContent = "Copy Code"), 2000);
        });
      });

      preEl.parentNode.insertBefore(actionBar, preEl);
    });
  }

  currentProposalsData = proposals;
  renderProposals(currentProposalsData);

  rawComposedPrompt = data.composedPromptPreview || "No prompt preview.";
  if (composedPromptBox) {
    composedPromptBox.textContent = rawComposedPrompt;
  }

  switchResultTab("codeTab");
}

function renderProposals(proposals = []) {
  if (!proposalsList) return;

  const total = proposals.length;
  const selected = proposals.filter((p) => p.classification !== "FILTERED_OUT").length;
  const filtered = total - selected;

  if (filterAllCount) filterAllCount.textContent = total;
  if (filterSelectedCount) filterSelectedCount.textContent = selected;
  if (filterFilteredCount) filterFilteredCount.textContent = filtered;
  if (ppcTabCount) ppcTabCount.textContent = total;

  let filteredList = proposals;
  if (currentFilter === "selected") {
    filteredList = proposals.filter((p) => p.classification !== "FILTERED_OUT");
  } else if (currentFilter === "filtered") {
    filteredList = proposals.filter((p) => p.classification === "FILTERED_OUT");
  }

  if (filteredList.length === 0) {
    proposalsList.innerHTML = `
      <div style="text-align: center; padding: 24px; color: var(--text-muted); font-size: 0.88rem;">
        No proposals matching the current filter.
      </div>
    `;
    return;
  }

  proposalsList.innerHTML = filteredList
    .map((prop, idx) => {
      const isHighlyUseful = prop.classification === "HIGHLY_USEFUL";
      const isUseful = prop.classification === "USEFUL" || prop.classification === "BASELINE_CONTEXT";

      const cardClass = isHighlyUseful
        ? "ppc-proposal-card highly-useful"
        : isUseful
        ? "ppc-proposal-card useful"
        : "ppc-proposal-card filtered-out";

      const badgeHtml = isHighlyUseful
        ? `<span class="badge-highly-useful">HIGHLY USEFUL (${prop.utilityPercent}%)</span>`
        : isUseful
        ? `<span class="badge-useful">${escapeHtml(prop.statusBadge || "RELEVANT")} (${prop.utilityPercent}%)</span>`
        : `<span class="badge-filtered">FILTERED OUT (${prop.utilityPercent}%)</span>`;

      const meterColor = isHighlyUseful ? "green" : isUseful ? "blue" : "gray";

      return `
        <div class="${cardClass}">
          <div class="ppc-card-top">
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="font-weight: 700; color: var(--text-muted); font-size: 0.78rem;">#${idx + 1}</span>
              <span class="ppc-card-filename">${escapeHtml(prop.fileName)}</span>
              <span style="font-size: 0.76rem; color: var(--text-muted); font-family: 'Fira Code', monospace;">
                Lines ${prop.startLine}-${prop.endLine}
              </span>
            </div>
            <div class="ppc-badges-group">
              <span class="badge-category">${escapeHtml(prop.category)}</span>
              ${badgeHtml}
            </div>
          </div>

          <div style="font-size: 0.88rem; font-weight: 600; color: var(--text-main); margin-bottom: 4px;">
            ${escapeHtml(prop.sectionTitle || prop.fileName)}
          </div>

          <div class="utility-meter-wrap" title="Utility Score: ${prop.utilityPercent}%">
            <div class="utility-meter-fill ${meterColor}" style="width: ${prop.utilityPercent}%"></div>
          </div>

          <div class="ppc-rationale-box">
            <strong>PPC Decision:</strong>
            <span>${escapeHtml(prop.rationale || "Evaluated by PPC classifier.")}</span>
          </div>

          <details style="margin-top: 8px;">
            <summary style="font-size: 0.78rem; font-weight: 600; color: var(--primary); cursor: pointer;">
              View Code Snippet (${prop.lineCount} lines)
            </summary>
            <div class="ppc-code-snippet-wrap">${escapeHtml(prop.codeSnippet)}</div>
          </details>
        </div>
      `;
    })
    .join("");
}

window.filterProposals = function (filterType) {
  currentFilter = filterType;
  const chips = document.querySelectorAll(".ppc-filter-chip");
  chips.forEach((c) => {
    c.classList.toggle("active", c.textContent.toLowerCase().includes(filterType));
  });
  renderProposals(currentProposalsData);
};

window.copyComposedPrompt = function () {
  if (!rawComposedPrompt) return;
  navigator.clipboard.writeText(rawComposedPrompt).then(() => {
    showToast("Composed prompt copied to clipboard!");
  });
};

if (completeBtn) {
  completeBtn.addEventListener("click", runCodeCompletion);
}

if (inspectProposalsBtn) {
  inspectProposalsBtn.addEventListener("click", inspectProposalsOnly);
}

if (completionInput) {
  completionInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      runCodeCompletion();
    }
  });
}

// ==========================================================
// 4. SEMANTIC CODE SEARCH LOGIC
// ==========================================================
window.runSemanticPreset = function(q) {
  if (!semanticQueryInput) return;
  semanticQueryInput.value = q;
  handleSemanticSearch();
};

if (semanticSearchBtn) {
  semanticSearchBtn.addEventListener("click", handleSemanticSearch);
}

if (semanticQueryInput) {
  semanticQueryInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleSemanticSearch();
  });
}

async function handleSemanticSearch() {
  const q = semanticQueryInput ? semanticQueryInput.value.trim() : "";
  if (!q) return;

  if (semanticSearchBtn) {
    semanticSearchBtn.disabled = true;
    semanticSearchBtn.innerHTML = `<div class="spinner" style="border-top-color:#fff;"></div> Searching...`;
  }
  if (semanticResultsSection) semanticResultsSection.style.display = "none";
  if (semanticResultsList) semanticResultsList.innerHTML = "";

  try {
    const res = await fetch(`${API_BASE}/semantic-search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: q }),
    });

    const data = await res.json();
    if (res.ok && data.results) {
      renderSemanticResults(q, data.results);
    } else {
      showToast(data.error || "Semantic search error");
    }
  } catch (err) {
    showToast("Could not connect to backend");
  } finally {
    if (semanticSearchBtn) {
      semanticSearchBtn.disabled = false;
      semanticSearchBtn.innerHTML = `Search Codebase`;
    }
  }
}

function renderSemanticResults(query, results) {
  if (semanticEmptyState) semanticEmptyState.style.display = "none";
  if (semanticQueryDisplay) semanticQueryDisplay.textContent = `"${query}"`;
  if (semanticMatchesCount) {
    semanticMatchesCount.textContent = `Retrieved ${results.length} conceptually relevant files matching your intent.`;
  }
  if (!semanticResultsList) return;
  semanticResultsList.innerHTML = "";

  if (results.length === 0) {
    semanticResultsList.innerHTML = "<p style='color: var(--text-muted); font-size: 0.88rem; padding: 12px;'>No semantic matches found above the similarity threshold.</p>";
    if (semanticResultsSection) semanticResultsSection.style.display = "block";
    return;
  }

  results.forEach((item, idx) => {
    const card = document.createElement("div");
    card.className = "semantic-result-card";
    const previewId = `codePreview_${idx}`;

    card.innerHTML = `
      <div class="semantic-result-header">
        <div>
          <span class="semantic-filename">${escapeHtml(item.fileName)}</span>
        </div>
        <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
          <span class="similarity-pill">${item.similarityPercent}% Match</span>
          <button class="btn btn-emerald btn-sm" onclick="completeWithSnippet('${escapeHtml(item.fileName)}', '${escapeHtml(item.fileSummary)}')">
            Complete Code with PPC ⚡
          </button>
          <button class="btn btn-secondary btn-sm" onclick="askAboutFile('${escapeHtml(item.fileName)}', '${escapeHtml(query)}')">
            Ask in Chat
          </button>
        </div>
      </div>
      <div class="semantic-summary">
        <strong>Summary:</strong> ${escapeHtml(item.fileSummary)}
      </div>
      <div class="code-preview-wrap">
        <div class="code-preview-header">
          <span>Code Snippet</span>
          <button class="toggle-code-btn" type="button" onclick="toggleCodePreview('${previewId}', this)">
            Expand Full Code
          </button>
        </div>
        <pre class="code-preview" id="${previewId}"><code>${escapeHtml(item.sourceCodeSnippet || "// Empty file")}</code></pre>
      </div>
    `;

    semanticResultsList.appendChild(card);

    const codeEl = card.querySelector(`#${previewId} code`);
    if (codeEl) {
      hljs.highlightElement(codeEl);
    }
  });

  if (semanticResultsSection) semanticResultsSection.style.display = "block";
}

window.toggleCodePreview = function(id, btn) {
  const pre = document.getElementById(id);
  if (!pre) return;
  if (pre.classList.contains("expanded")) {
    pre.classList.remove("expanded");
    btn.textContent = "Expand Full Code";
  } else {
    pre.classList.add("expanded");
    btn.textContent = "Collapse Code";
  }
};

window.askAboutFile = function(fileName, query) {
  const prompt = `Explain how ${fileName} works in relation to "${query}".`;
  window.location.href = `index.html?prompt=${encodeURIComponent(prompt)}`;
};
