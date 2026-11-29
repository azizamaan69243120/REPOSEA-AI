import { GithubRepoLoader } from "@langchain/community/document_loaders/web/github";
import dotenv from "dotenv";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { execFile, spawn } from "child_process";
import { promisify } from "util";
import os from "os";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const workspaceRoot = path.resolve(__dirname, "../../");

dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

// Files and directories to strictly exclude from indexing
const IGNORED_PATTERNS = [
  /\.env(\..+)?$/i,
  /(^|\/)node_modules(\/|$)/i,
  /(^|\/)\.git(\/|$)/i,
  /(^|\/)\.github(\/|$)/i,
  /(^|\/)\.vscode(\/|$)/i,
  /(^|\/)\.idea(\/|$)/i,
  /(^|\/)dist(\/|$)/i,
  /(^|\/)build(\/|$)/i,
  /(^|\/)target(\/|$)/i,
  /(^|\/)vendor(\/|$)/i,
  /(^|\/)coverage(\/|$)/i,
  /(^|\/)__pycache__(\/|$)/i,
  /(^|\/)\.next(\/|$)/i,
  /\.test\.[a-z0-9]+$/i,
  /\.spec\.[a-z0-9]+$/i,
  /(^|\/)__tests__(\/|$)/i,
  /package-lock\.json$/i,
  /yarn\.lock$/i,
  /pnpm-lock\.yaml$/i,
  /Cargo\.lock$/i,
  /poetry\.lock$/i,
  /composer\.lock$/i,
  /embeddings(\.|\w+)?\.json$/i,
  /activeRepo\.json$/i,
  /repoSummary(\.|\w+)?\.json$/i,
  /repositories\.json$/i,
  /\.(png|jpe?g|gif|svg|ico|webp|avif|bmp|tiff?)$/i,
  /\.(mp4|mp3|wav|ogg|webm|avi|mov)$/i,
  /\.(zip|tar|gz|bz2|xz|7z|rar|exe|dll|so|dylib|bin|iso|jar|war|class|pyc|o|a|lib)$/i,
  /\.(pdf|doc|docx|ppt|pptx|xls|xlsx)$/i,
  /\.(woff2?|eot|ttf|otf)$/i,
  /\.(map|min\.js|min\.css|d\.ts)$/i,
  /\.(resx|designer\.cs|csproj\.user|suo)$/i,
  /\.DS_Store$/i,
  /Thumbs\.db$/i,
];

const SOURCE_CODE_EXTS = new Set([
  ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx",
  ".py", ".go", ".rs", ".java", ".kt", ".kts", ".scala",
  ".cs", ".fs", ".vb", ".cpp", ".cc", ".cxx", ".c", ".h", ".hpp",
  ".rb", ".php", ".swift", ".dart", ".lua", ".r", ".jl",
  ".vue", ".svelte", ".astro", ".html", ".css", ".scss", ".sql", ".sh",
]);

const MANIFEST_RE = /^(readme(\.md|\.txt)?|package\.json|requirements\.txt|pyproject\.toml|setup\.py|go\.mod|cargo\.toml|pom\.xml|build\.gradle(\.kts)?|gemfile|composer\.json|cmakelists\.txt|makefile|dockerfile)$/i;
const CORE_NAME_RE = /(^|\/)(index|main|app|server|core|cli|api|router|routes|config|client|manager|engine|service|controller|handler|model|program|startup)\.[a-z0-9]+$/i;

function shouldIgnoreFile(filePath) {
  const normalized = filePath.replace(/\\/g, "/");
  return IGNORED_PATTERNS.some((pattern) => pattern.test(normalized));
}

function scoreFilePriority(filePath) {
  const normalized = filePath.replace(/\\/g, "/");
  const baseName = path.posix.basename(normalized);
  const ext = path.posix.extname(normalized).toLowerCase();
  const depth = normalized.split("/").length - 1;

  let score = 0;
  if (depth === 0 && MANIFEST_RE.test(baseName)) score += 140;
  else if (MANIFEST_RE.test(baseName)) score += 30;

  if (CORE_NAME_RE.test(normalized)) score += 80;
  if (SOURCE_CODE_EXTS.has(ext)) score += 60;
  else if (ext === ".md" || ext === ".json" || ext === ".yaml" || ext === ".yml" || ext === ".toml") score += 20;
  else if (ext === ".xml" || ext === ".csproj" || ext === ".sln") score += 10;

  if (/^(src|lib|app|core|backend|frontend|server|cmd|pkg|internal)\//i.test(normalized)) {
    score += 35;
  }

  // Deprioritize tests, examples, docs, and benchmarks so core source files win
  if (/(^|\/)(tests?|examples?|samples?|docs?|benchmarks?|fixtures?)(\/|$)/i.test(normalized)) {
    score -= 90;
  }

  // Prefer shallower files so we capture top-level architecture before deep leaves
  score -= depth * 6;
  return score;
}

function selectTopFiles(filePaths, maxFiles = 35) {
  const filtered = filePaths
    .map((p) => p.replace(/\\/g, "/").trim())
    .filter((p) => p && !p.startsWith("-") && !shouldIgnoreFile(p));

  filtered.sort((a, b) => {
    const diff = scoreFilePriority(b) - scoreFilePriority(a);
    return diff !== 0 ? diff : a.localeCompare(b);
  });

  return filtered.slice(0, maxFiles);
}

function sanitizeErrorMessage(msg, token) {
  if (!token || !msg) return msg;
  return String(msg).split(token).join("***");
}

function runGitStdin(args, stdinText, timeoutMs = 30000) {
  const gitBinary = process.platform === "win32" ? "git.exe" : "git";
  return new Promise((resolve, reject) => {
    const child = spawn(gitBinary, args, {
      windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    });

    let stderr = "";
    let stdout = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`git ${args[0]} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout);
      else reject(new Error(stderr || `git exited with code ${code}`));
    });

    if (stdinText) {
      child.stdin.write(stdinText);
    }
    child.stdin.end();
  });
}

/**
 * Parses GitHub owner and repository name from various URL formats.
 */
export function parseRepoUrl(url) {
  const trimmed = (url || "").trim();
  const match = trimmed.match(/github\.com\/([^\/\s]+)\/([^\/\s#?]+)/i);
  if (match) {
    let repo = match[2];
    if (repo.endsWith(".git")) repo = repo.slice(0, -4);
    return { owner: match[1], repo };
  }
  const shortMatch = trimmed.match(/^([a-zA-Z0-9_\-\.]+)\/([a-zA-Z0-9_\-\.]+)$/);
  if (shortMatch && !trimmed.includes(" ")) {
    return { owner: shortMatch[1], repo: shortMatch[2] };
  }
  return null;
}

/**
 * Loads project files directly from local workspace directory.
 */
async function loadLocalWorkspaceFiles() {
  const candidatePaths = [];

  async function walk(dir) {
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relativePath = path.relative(workspaceRoot, fullPath).replace(/\\/g, "/");
      if (shouldIgnoreFile(relativePath)) continue;

      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        candidatePaths.push(relativePath);
      }
    }
  }

  await walk(workspaceRoot);
  const selected = selectTopFiles(candidatePaths, 35);
  const results = [];

  await Promise.all(
    selected.map(async (relPath) => {
      try {
        const fullPath = path.join(workspaceRoot, relPath);
        const stats = await fs.stat(fullPath);
        if (stats.size > 80000 || stats.size === 0) return;

        const content = await fs.readFile(fullPath, "utf-8");
        if (content.includes("\0") || !content.trim()) return;

        results.push({
          pageContent: content,
          metadata: { source: relPath, repository: "local" },
        });
      } catch {}
    })
  );

  // Preserve priority order
  const orderMap = new Map(selected.map((p, idx) => [p, idx]));
  results.sort((a, b) => (orderMap.get(a.metadata.source) ?? 999) - (orderMap.get(b.metadata.source) ?? 999));
  return results;
}

/**
 * Reads prioritized code files from a cloned directory.
 */
async function extractFilesFromDirectory(dir, repoUrl, maxFiles = 30) {
  const allPaths = [];

  async function walk(currentDir) {
    let entries = [];
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relativePath = path.relative(dir, fullPath).replace(/\\/g, "/");
      if (shouldIgnoreFile(relativePath)) continue;

      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        allPaths.push(relativePath);
      }
    }
  }

  await walk(dir);
  const selected = selectTopFiles(allPaths, maxFiles + 10);
  const results = [];

  await Promise.all(
    selected.map(async (relPath) => {
      try {
        const fullPath = path.join(dir, relPath);
        const stats = await fs.stat(fullPath);
        if (stats.size > 80000 || stats.size === 0) return;

        const content = await fs.readFile(fullPath, "utf-8");
        if (content.includes("\0") || !content.trim()) return;

        results.push({
          pageContent: content,
          metadata: { source: relPath, repository: repoUrl },
        });
      } catch {}
    })
  );

  const orderMap = new Map(selected.map((p, idx) => [p, idx]));
  results.sort((a, b) => (orderMap.get(a.metadata.source) ?? 999) - (orderMap.get(b.metadata.source) ?? 999));
  return results.slice(0, maxFiles);
}

/**
 * Fast treeless sparse git clone: fetches only tree metadata first (~1-3s even on 20k-file repos),
 * selects top prioritized files, and downloads only those ~35 blobs.
 * Falls back to full shallow clone if sparse partial clone is unsupported.
 */
async function cloneWithGit(owner, repo, token, onProgress = null) {
  const tempDir = path.join(os.tmpdir(), `reposea-${owner}-${repo}-${Date.now()}`);
  const gitBinary = process.platform === "win32" ? "git.exe" : "git";
  const canonicalUrl = `https://github.com/${owner}/${repo}`;
  const cloneUrl = token
    ? `https://x-access-token:${encodeURIComponent(token)}@github.com/${owner}/${repo}.git`
    : `https://github.com/${owner}/${repo}.git`;

  const execOpts = {
    timeout: 45000,
    windowsHide: true,
    maxBuffer: 30 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  };

  try {
    onProgress?.({ stage: 1, detail: `Cloning ${owner}/${repo} file tree...` });
    console.log(`[Git Clone] Executing fast sparse clone for ${canonicalUrl}...`);

    try {
      await execFileAsync(
        gitBinary,
        ["-c", "http.proxy=", "-c", "https.proxy=", "clone", "--depth", "1", "--single-branch", "--filter=blob:none", "--sparse", cloneUrl, tempDir],
        execOpts
      );

      const { stdout } = await execFileAsync(
        gitBinary,
        ["-C", tempDir, "ls-tree", "-r", "--name-only", "--full-tree", "HEAD"],
        execOpts
      );

      const allFiles = stdout.split(/\r?\n/).filter(Boolean);
      onProgress?.({ stage: 2, detail: `Filtering ${allFiles.length} repository files...` });
      const selected = selectTopFiles(allFiles, 35);

      if (selected.length === 0) {
        throw new Error("No eligible source code files found after filtering.");
      }

      await runGitStdin(
        ["-c", "http.proxy=", "-c", "https.proxy=", "-C", tempDir, "sparse-checkout", "set", "--no-cone", "--stdin"],
        selected.join("\n") + "\n",
        45000
      );

      const docs = [];
      await Promise.all(
        selected.map(async (relPath) => {
          try {
            const fullPath = path.join(tempDir, relPath);
            const stats = await fs.stat(fullPath);
            if (stats.size > 80000 || stats.size === 0) return;

            const content = await fs.readFile(fullPath, "utf-8");
            if (content.includes("\0") || !content.trim()) return;

            docs.push({
              pageContent: content,
              metadata: { source: relPath, repository: canonicalUrl },
            });
          } catch {}
        })
      );

      const orderMap = new Map(selected.map((p, idx) => [p, idx]));
      docs.sort((a, b) => (orderMap.get(a.metadata.source) ?? 999) - (orderMap.get(b.metadata.source) ?? 999));
      const finalDocs = docs.slice(0, 30);

      if (finalDocs.length > 0) {
        console.log(`[Git Clone] Fast sparse clone extracted ${finalDocs.length} code files (from ${allFiles.length} total).`);
        return finalDocs;
      }
    } catch (sparseErr) {
      console.warn(`[Git Sparse Notice]: ${sanitizeErrorMessage(sparseErr.message, token)}. Trying standard shallow clone...`);
      await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }

    // Standard shallow clone fallback
    await execFileAsync(
      gitBinary,
      ["-c", "http.proxy=", "-c", "https.proxy=", "clone", "--depth", "1", "--single-branch", cloneUrl, tempDir],
      { ...execOpts, timeout: 60000 }
    );

    const docs = await extractFilesFromDirectory(tempDir, canonicalUrl, 30);
    console.log(`[Git Clone] Standard shallow clone extracted ${docs.length} code files.`);
    return docs;
  } catch (err) {
    const safeMsg = sanitizeErrorMessage(err.message, token);
    console.warn(`[Git Clone Notice]: ${safeMsg}`);
    throw new Error(safeMsg);
  } finally {
    try {
      await fs.rm(tempDir, { recursive: true, force: true });
    } catch {}
  }
}

/**
 * Retrieves repository default branch from GitHub API (used only for LangChain fallback).
 */
async function detectDefaultBranch(owner, repo, token) {
  const headers = {
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "RepoSea-AI-App",
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers,
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const data = await res.json();
      return data.default_branch || "main";
    }
  } catch {}
  return "main";
}

/**
 * Universal GitHub repository loader:
 * Uses fast sparse git clone primary path (immune to GitHub REST API rate limits),
 * with LangChain GithubRepoLoader as a fallback if git is unavailable.
 */
export default async function loadGithubRepo(githubURL, githubToken, onProgress = null) {
  const token = githubToken || process.env.GITHUB_ACCESS_TOKEN || undefined;
  const trimmed = (githubURL || "").trim();
  const parsed = parseRepoUrl(trimmed);

  console.log(`[GitHub Loader] Processing repository: "${githubURL}"`);

  // 1. Check if explicitly local workspace project
  const isLocalProject =
    trimmed.toLowerCase() === "local" ||
    (parsed && parsed.owner.toLowerCase() === "arshadazeem-21" && parsed.repo.toLowerCase() === "reposea");

  if (isLocalProject) {
    console.log("[GitHub Loader] Loading local workspace files...");
    onProgress?.({ stage: 1, detail: "Loading local workspace files..." });
    const localDocs = await loadLocalWorkspaceFiles();
    if (localDocs.length > 0) return localDocs;
  }

  if (!parsed) {
    throw new Error(`Invalid GitHub repository URL: "${githubURL}". Please provide a format like https://github.com/owner/repo`);
  }

  const { owner, repo } = parsed;
  const canonicalUrl = `https://github.com/${owner}/${repo}`;

  // 2. Primary fast path: Sparse / shallow Git clone (no REST API rate limits, ~2-7s)
  try {
    const gitDocs = await cloneWithGit(owner, repo, token, onProgress);
    if (gitDocs.length > 0) return gitDocs;
  } catch (cloneErr) {
    console.warn("[GitHub Loader] Git clone primary path notice:", cloneErr.message);
  }

  // 3. Fallback: LangChain GithubRepoLoader (useful if git binary is unavailable)
  try {
    onProgress?.({ stage: 1, detail: `Fetching ${owner}/${repo} via GitHub API...` });
    const defaultBranch = await detectDefaultBranch(owner, repo, token);
    console.log(`[GitHub Loader] Fallback: LangChain GithubRepoLoader (branch: ${defaultBranch})...`);
    const loaderOptions = {
      branch: defaultBranch,
      recursive: true,
      maxConcurrency: 4,
      ignoreFiles: [
        ".gitignore",
        "node_modules/**",
        "dist/**",
        "build/**",
        ".git/**",
        "package-lock.json",
        "yarn.lock",
        "pnpm-lock.yaml",
        "*.png",
        "*.jpg",
        "*.jpeg",
        "*.gif",
        "*.svg",
        "*.ico",
        "*.pdf",
        "*.zip",
        "*.tar",
        "*.gz",
        "*.lock",
        "*.min.js",
        "*.min.css",
        "*.map",
      ],
    };

    if (token) loaderOptions.accessToken = token;

    const loader = new GithubRepoLoader(canonicalUrl, loaderOptions);
    const docs = await loader.load();

    if (Array.isArray(docs) && docs.length > 0) {
      console.log(`[GitHub Loader] LangChain successfully loaded ${docs.length} documents.`);
      return docs;
    }
  } catch (err) {
    console.warn(`[GitHub Loader] LangChain loader failed (${err.message}).`);
  }

  throw new Error(
    `Unable to fetch repository "${owner}/${repo}". Please check that the URL is valid and public, or provide a GitHub Personal Access Token.`
  );
}
