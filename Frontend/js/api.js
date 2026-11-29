// ==========================================================
// REPOSEA AI - COMMON API & UTILITY HELPERS
// ==========================================================

const API_BASE = window.location.protocol.startsWith("http") 
  ? window.location.origin 
  : "http://localhost:8080";

/**
 * Escapes unsafe characters for safe DOM insertion.
 */
function escapeHtml(s) {
  if (!s) return "";
  return String(s).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[m]);
}

/**
 * Displays a non-intrusive toast notification in bottom right.
 */
function showToast(msg) {
  let toast = document.getElementById("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 3200);
}

