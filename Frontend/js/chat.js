// ==========================================================
// CHAT & ANSWERS PAGE LOGIC
// ==========================================================

const chatMessages = document.getElementById("chatMessages");
const emptyState = document.getElementById("emptyState");
const chatInput = document.getElementById("chatInput");
const sendBtn = document.getElementById("sendBtn");
const clearChatBtn = document.getElementById("clearChatBtn");
const chatRepoName = document.getElementById("chatRepoName");
const chatRepoFiles = document.getElementById("chatRepoFiles");

// Update chat banner with active repo info
function renderChatRepoBanner(data) {
  if (!data) return;
  const displayName = data.name || (data.githubURL || data.url ? (data.githubURL || data.url).split("/").slice(-2).join("/") : "Active Codebase");
  if (chatRepoName) chatRepoName.textContent = displayName;
  if (chatRepoFiles) {
    chatRepoFiles.textContent = `${data.filesCount || 0} indexed files`;
    chatRepoFiles.style.display = "inline-block";
  }
}

// 1. Immediately apply if activeRepoData was already fetched by navbar
if (window.activeRepoData) {
  renderChatRepoBanner(window.activeRepoData);
}

// 2. Listen to activeRepoLoaded event from navbar
window.addEventListener("activeRepoLoaded", (e) => {
  renderChatRepoBanner(e.detail);
});

// 3. Direct pre-flight fetch to guarantee it is NEVER stuck on "Loading..."
async function ensureChatRepoBanner() {
  try {
    const res = await fetch(`${API_BASE}/api/active-repo`);
    if (res.ok) {
      const data = await res.json();
      window.activeRepoData = data;
      renderChatRepoBanner(data);
    }
  } catch {}
}
ensureChatRepoBanner();

// 4. React to repository switches
window.addEventListener("repoSwitched", (e) => {
  const switched = e.detail;
  if (switched) {
    renderChatRepoBanner(switched);
    appendSystemNotice(`Active repository switched to **${switched.name}** (${switched.filesCount} indexed files). You can now ask questions about this codebase.`);
  }
});

window.askPreset = function(promptText) {
  if (!chatInput) return;
  chatInput.value = promptText;
  sendMessage();
};

if (chatInput) {
  chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  chatInput.addEventListener("input", () => {
    chatInput.style.height = "auto";
    chatInput.style.height = Math.min(chatInput.scrollHeight, 140) + "px";
  });
}

if (sendBtn) {
  sendBtn.addEventListener("click", sendMessage);
}

if (clearChatBtn) {
  clearChatBtn.addEventListener("click", () => {
    if (!chatMessages) return;
    chatMessages.innerHTML = "";
    if (emptyState) {
      chatMessages.appendChild(emptyState);
      emptyState.style.display = "block";
    }
  });
}

async function sendMessage() {
  const query = chatInput ? chatInput.value.trim() : "";
  if (!query) return;

  if (emptyState && emptyState.style.display !== "none") {
    emptyState.style.display = "none";
  }

  appendUserMessage(query);
  if (chatInput) {
    chatInput.value = "";
    chatInput.style.height = "44px";
  }

  if (sendBtn) {
    sendBtn.disabled = true;
    sendBtn.innerHTML = `<div class="spinner" style="border-top-color:#fff;"></div>`;
  }

  const aiMsgEl = appendAIMessagePlaceholder();

  try {
    const res = await fetch(`${API_BASE}/ask-question`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userQuery: query }),
    });

    const data = await res.json();
    if (res.ok) {
      updateAIMessage(aiMsgEl, data.AI_Summary, data.relevantFiles);
    } else {
      let detailMsg = data.details || "";
      try {
        const parsed = typeof detailMsg === "string" ? JSON.parse(detailMsg) : detailMsg;
        if (parsed && parsed.error && parsed.error.message) {
          detailMsg = parsed.error.message;
        }
      } catch {}
      updateAIMessage(aiMsgEl, `**Notice:** ${data.error || "Could not generate answer"}\n\n${detailMsg ? "> " + detailMsg : ""}`);
    }
  } catch (err) {
    updateAIMessage(aiMsgEl, `**Connection Error:** Could not reach backend server at \`${API_BASE}\`.`);
  } finally {
    if (sendBtn) {
      sendBtn.disabled = false;
      sendBtn.innerHTML = `Send`;
    }
  }
}

function appendUserMessage(text) {
  if (!chatMessages) return;
  const msg = document.createElement("div");
  msg.className = "message user";
  msg.innerHTML = `
    <div class="msg-header user-header">You</div>
    <div class="bubble">${escapeHtml(text)}</div>
  `;
  chatMessages.appendChild(msg);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function appendAIMessagePlaceholder() {
  if (!chatMessages) return null;
  const msg = document.createElement("div");
  msg.className = "message ai";
  msg.innerHTML = `
    <div class="msg-header ai-header">RepoSea AI</div>
    <div class="bubble">
      <div style="display: flex; align-items: center; gap: 8px; color: var(--text-muted); font-size: 0.88rem;">
        <div class="spinner"></div> Synthesizing answer with Gemini...
      </div>
    </div>
  `;
  chatMessages.appendChild(msg);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return msg;
}

function updateAIMessage(el, markdown, relevantFiles = []) {
  if (!el) return;
  const bubble = el.querySelector(".bubble");
  const parsed = marked.parse(markdown || "No response generated.");

  const header = el.querySelector(".ai-header");
  if (header) {
    header.innerHTML = `
      <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
        <span>RepoSea AI</span>
        <button class="copy-answer-btn" type="button" title="Copy response to clipboard">Copy Answer</button>
      </div>
    `;
    const copyBtn = header.querySelector(".copy-answer-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        navigator.clipboard.writeText(markdown).then(() => {
          copyBtn.textContent = "Copied!";
          setTimeout(() => (copyBtn.textContent = "Copy Answer"), 2000);
        });
      });
    }
  }

  let filesHtml = "";
  if (relevantFiles && relevantFiles.length > 0) {
    filesHtml = `
      <div class="sources-footer">
        <span class="sources-label">Referenced Code Files:</span>
        ${relevantFiles.map((f) => `<span class="file-badge">${escapeHtml(f)}</span>`).join("")}
      </div>
    `;
  }

  bubble.innerHTML = `
    <div class="prose">${parsed}</div>
    ${filesHtml}
  `;

  // Add copy buttons to code blocks
  bubble.querySelectorAll("pre").forEach((pre) => {
    const wrapper = document.createElement("div");
    wrapper.className = "code-wrapper";
    pre.parentNode.insertBefore(wrapper, pre);
    wrapper.appendChild(pre);

    const copyBtn = document.createElement("button");
    copyBtn.className = "code-copy-btn";
    copyBtn.textContent = "Copy";
    copyBtn.addEventListener("click", () => {
      const code = pre.querySelector("code") ? pre.querySelector("code").innerText : pre.innerText;
      navigator.clipboard.writeText(code).then(() => {
        copyBtn.textContent = "Copied!";
        setTimeout(() => (copyBtn.textContent = "Copy"), 2000);
      });
    });
    wrapper.appendChild(copyBtn);
  });

  bubble.querySelectorAll("pre code").forEach((block) => hljs.highlightElement(block));
  if (chatMessages) chatMessages.scrollTop = chatMessages.scrollHeight;
}

function appendSystemNotice(text) {
  if (!chatMessages) return;
  if (emptyState && emptyState.style.display !== "none") {
    emptyState.style.display = "none";
  }
  const msgDiv = document.createElement("div");
  msgDiv.className = "message ai";
  msgDiv.style.alignSelf = "center";
  msgDiv.style.maxWidth = "85%";
  msgDiv.innerHTML = `
    <div style="background: var(--bg-subtle); border: 1px solid var(--border); border-radius: var(--radius-full); padding: 6px 16px; font-size: 0.8rem; color: var(--text-muted); text-align: center;">
      ${text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')}
    </div>
  `;
  chatMessages.appendChild(msgDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Auto-run if URL query prompt is passed (e.g. from Search page)
window.addEventListener("DOMContentLoaded", () => {
  const urlParams = new URLSearchParams(window.location.search);
  const promptParam = urlParams.get("prompt");
  if (promptParam && chatInput) {
    chatInput.value = promptParam;
    sendMessage();
  }
});

