// ==========================================================
// CODE COMPLETION & PROMPT PROPOSAL CLASSIFIER (PPC) LOGIC
// ==========================================================

const completionInput = document.getElementById("completionInput");
const completeBtn = document.getElementById("completeBtn");
const inspectProposalsBtn = document.getElementById("inspectProposalsBtn");
const resultsWrapper = document.getElementById("resultsWrapper");
const generatedCodeContent = document.getElementById("generatedCodeContent");
const proposalsList = document.getElementById("proposalsList");
const composedPromptBox = document.getElementById("composedPromptBox");

const chatRepoName = document.getElementById("chatRepoName");
const chatRepoFiles = document.getElementById("chatRepoFiles");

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

let currentProposalsData = [];
let currentFilter = "all";
let rawComposedPrompt = "";

// 1. Render active codebase info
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

// 2. Preset chip runner
window.runPreset = function (text) {
  if (!completionInput) return;
  completionInput.value = text;
  runCodeCompletion();
};

// 3. Tab switching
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

// 4. Stepper visual states
function updateStepper(stage, status, metricText = "") {
  if (stage === 1) {
    stepCard1.className = `ppc-step-card ${status}`;
    if (metricText) stepMetric1.textContent = metricText;
  } else if (stage === 2) {
    stepCard2.className = `ppc-step-card ${status}`;
    if (metricText) stepMetric2.textContent = metricText;
  } else if (stage === 3) {
    stepCard3.className = `ppc-step-card ${status}`;
    if (metricText) stepMetric3.textContent = metricText;
  }
}

function resetStepper() {
  stepCard1.className = "ppc-step-card";
  stepCard2.className = "ppc-step-card";
  stepCard3.className = "ppc-step-card";
  stepMetric1.textContent = "Scanning files...";
  stepMetric2.textContent = "Classifying utility...";
  stepMetric3.textContent = "Synthesizing code...";
}

// 5. Main Execution: Complete Code with PPC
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
    showToast("Error generating completion code.");
  } finally {
    if (completeBtn) {
      completeBtn.disabled = false;
      completeBtn.innerHTML = `Complete Code with PPC ⚡`;
    }
    if (inspectProposalsBtn) inspectProposalsBtn.disabled = false;
  }
}

// 6. Inspect Proposals Only (Stages 1 & 2 without calling LLM)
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

    // Metrics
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

// 7. Render full completion results
function renderCompletionSuccess(data) {
  const ppc = data.ppcClassification || {};
  const proposals = ppc.allEvaluated || data.proposals || [];

  updateStepper(1, "completed", `${proposals.length} discovered`);
  updateStepper(2, "completed", `${ppc.selectedCount || 0} selected (${ppc.acceptanceRate || 0}%)`);
  updateStepper(3, "completed", `${data.modelUsed || "Gemini"} synthesized`);

  // Update metrics
  if (statDiscovered) statDiscovered.textContent = ppc.evaluatedCount || proposals.length;
  if (statSelected) statSelected.textContent = ppc.selectedCount || 0;
  if (statFiltered) statFiltered.textContent = ppc.filteredCount || 0;
  if (statRate) statRate.textContent = `${ppc.acceptanceRate || 0}%`;

  if (aiModelBadge) aiModelBadge.textContent = data.modelUsed || "Gemini";
  if (aiDurationBadge) aiDurationBadge.textContent = `${((data.durationMs || 1000) / 1000).toFixed(1)}s`;

  // Render Generated Code Markdown
  if (generatedCodeContent) {
    const rawMarkdown = data.generatedCode || "No code generated.";
    const renderedHtml = marked.parse(rawMarkdown);
    generatedCodeContent.innerHTML = renderedHtml;

    // Enhance code blocks with syntax highlighting & copy buttons
    generatedCodeContent.querySelectorAll("pre").forEach((preEl) => {
      const codeEl = preEl.querySelector("code");
      if (codeEl) {
        hljs.highlightElement(codeEl);
      }

      // Add copy action bar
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

  // Render PPC proposals breakdown
  currentProposalsData = proposals;
  renderProposals(currentProposalsData);

  // Render Composed Prompt
  rawComposedPrompt = data.composedPromptPreview || "No prompt preview.";
  if (composedPromptBox) {
    composedPromptBox.textContent = rawComposedPrompt;
  }

  switchResultTab("codeTab");
}

// 8. Render proposals list in PPC Decisions tab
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
      const isUseful = prop.classification === "USEFUL";
      const isFiltered = prop.classification === "FILTERED_OUT";

      const cardClass = isHighlyUseful
        ? "ppc-proposal-card highly-useful"
        : isUseful
        ? "ppc-proposal-card useful"
        : "ppc-proposal-card filtered-out";

      const badgeHtml = isHighlyUseful
        ? `<span class="badge-highly-useful">HIGHLY USEFUL (${prop.utilityPercent}%)</span>`
        : isUseful
        ? `<span class="badge-useful">RELEVANT (${prop.utilityPercent}%)</span>`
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

          <!-- Section title -->
          <div style="font-size: 0.88rem; font-weight: 600; color: var(--text-main); margin-bottom: 4px;">
            ${escapeHtml(prop.sectionTitle || prop.fileName)}
          </div>

          <!-- Utility meter -->
          <div class="utility-meter-wrap" title="Utility Score: ${prop.utilityPercent}%">
            <div class="utility-meter-fill ${meterColor}" style="width: ${prop.utilityPercent}%"></div>
          </div>

          <!-- Rationale -->
          <div class="ppc-rationale-box">
            <strong>PPC Decision:</strong>
            <span>${escapeHtml(prop.rationale || "Evaluated by PPC classifier.")}</span>
          </div>

          <!-- Collapsible snippet -->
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

// 9. Filter button handler
window.filterProposals = function (filterType) {
  currentFilter = filterType;
  const chips = document.querySelectorAll(".ppc-filter-chip");
  chips.forEach((c) => {
    c.classList.toggle("active", c.textContent.toLowerCase().includes(filterType));
  });
  renderProposals(currentProposalsData);
};

// 10. Copy prompt helper
window.copyComposedPrompt = function () {
  if (!rawComposedPrompt) return;
  navigator.clipboard.writeText(rawComposedPrompt).then(() => {
    showToast("Composed prompt copied to clipboard!");
  });
};

// Event listeners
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
