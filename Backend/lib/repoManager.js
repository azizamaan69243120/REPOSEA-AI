import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, "../repos_data");
const registryPath = path.resolve(__dirname, "../repositories.json");
const activeRepoPath = path.resolve(__dirname, "../activeRepo.json");
const activeEmbeddingsPath = path.resolve(__dirname, "../embeddings.json");
const rootEmbeddingsPath = path.resolve(__dirname, "../../embeddings.json");
const activeSummaryPath = path.resolve(__dirname, "../repoSummary.json");

/**
 * Creates a clean, safe ID from a repository URL or name.
 */
export function createRepoId(urlOrName) {
  return (urlOrName || "repo")
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/[^a-z0-9_\-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Initializes registry and directories.
 */
export async function initRepoManager() {
  try {
    await fs.mkdir(dataDir, { recursive: true });
  } catch {}

  // Check if repositories.json exists; if not, create it
  try {
    await fs.access(registryPath);
  } catch {
    // If activeRepo.json exists, seed registry from it
    let initialRepos = [];
    try {
      const activeData = JSON.parse(await fs.readFile(activeRepoPath, "utf-8"));
      if (activeData && activeData.githubURL) {
        const id = createRepoId(activeData.githubURL);
        initialRepos.push({
          id,
          name: activeData.githubURL.split("/").slice(-2).join("/"),
          url: activeData.githubURL,
          filesCount: activeData.filesCount || 0,
          indexedAt: activeData.indexedAt || new Date().toISOString(),
          isActive: true,
        });

        // Backup existing embeddings and summary if present
        try {
          const embContent = await fs.readFile(activeEmbeddingsPath, "utf-8");
          await fs.writeFile(path.join(dataDir, `embeddings_${id}.json`), embContent);
        } catch {}

        try {
          const sumContent = await fs.readFile(activeSummaryPath, "utf-8");
          await fs.writeFile(path.join(dataDir, `summary_${id}.json`), sumContent);
        } catch {}
      }
    } catch {}

    await fs.writeFile(registryPath, JSON.stringify(initialRepos, null, 2));
  }
}

/**
 * Returns all connected repositories.
 */
export async function getRepositories() {
  await initRepoManager();
  try {
    const raw = await fs.readFile(registryPath, "utf-8");
    return JSON.parse(raw) || [];
  } catch {
    return [];
  }
}

/**
 * Returns the currently active repository metadata.
 */
export async function getActiveRepo() {
  await initRepoManager();
  const repos = await getRepositories();
  const active = repos.find((r) => r.isActive);
  if (active) return active;

  try {
    const raw = await fs.readFile(activeRepoPath, "utf-8");
    return JSON.parse(raw);
  } catch {
    return repos[0] || null;
  }
}

/**
 * Saves a newly indexed repository and sets it as the active repository.
 */
export async function saveIndexedRepository(repoMeta, embeddings, summary = null) {
  await initRepoManager();
  const { githubURL, filesCount, indexedAt } = repoMeta;
  const id = createRepoId(githubURL);
  const name = githubURL.split("/").slice(-2).join("/");

  const repoEmbeddingsFile = path.join(dataDir, `embeddings_${id}.json`);
  const repoSummaryFile = path.join(dataDir, `summary_${id}.json`);

  // 1. Write repository-specific files
  const embJson = JSON.stringify(embeddings, null, 2);
  await fs.writeFile(repoEmbeddingsFile, embJson);

  if (summary) {
    await fs.writeFile(repoSummaryFile, JSON.stringify(summary, null, 2));
  }

  // 2. Synchronize to global active files
  await fs.writeFile(activeEmbeddingsPath, embJson);
  try {
    await fs.writeFile(rootEmbeddingsPath, embJson);
  } catch {}

  const activeMeta = {
    id,
    name,
    githubURL,
    filesCount,
    indexedAt: indexedAt || new Date().toISOString(),
  };
  await fs.writeFile(activeRepoPath, JSON.stringify(activeMeta, null, 2));

  if (summary) {
    await fs.writeFile(activeSummaryPath, JSON.stringify(summary, null, 2));
  }

  // 3. Update repositories.json list
  const repos = await getRepositories();
  const existingIdx = repos.findIndex((r) => r.id === id || r.url.toLowerCase() === githubURL.toLowerCase());

  const repoItem = {
    id,
    name,
    url: githubURL,
    filesCount,
    indexedAt: indexedAt || new Date().toISOString(),
    isActive: true,
  };

  // Mark all others inactive
  repos.forEach((r) => (r.isActive = false));

  if (existingIdx !== -1) {
    repos[existingIdx] = repoItem;
  } else {
    repos.unshift(repoItem);
  }

  await fs.writeFile(registryPath, JSON.stringify(repos, null, 2));
  console.log(`[Repo Manager] Saved & activated repository: "${name}" (${filesCount} files)`);
  return repoItem;
}

/**
 * Switches the active repository and reloads its embeddings and summary.
 */
export async function switchActiveRepo(repoIdOrUrl) {
  await initRepoManager();
  const repos = await getRepositories();
  const targetId = createRepoId(repoIdOrUrl);

  const target = repos.find(
    (r) =>
      r.id === targetId ||
      r.id === repoIdOrUrl ||
      r.url.toLowerCase() === repoIdOrUrl.toLowerCase()
  );

  if (!target) {
    throw new Error(`Repository "${repoIdOrUrl}" not found in connected repositories.`);
  }

  // Mark target active
  repos.forEach((r) => (r.isActive = r.id === target.id));
  await fs.writeFile(registryPath, JSON.stringify(repos, null, 2));

  // Load and copy target embeddings to activeEmbeddingsPath
  const repoEmbeddingsFile = path.join(dataDir, `embeddings_${target.id}.json`);
  const repoSummaryFile = path.join(dataDir, `summary_${target.id}.json`);

  try {
    const embData = await fs.readFile(repoEmbeddingsFile, "utf-8");
    await fs.writeFile(activeEmbeddingsPath, embData);
    try {
      await fs.writeFile(rootEmbeddingsPath, embData);
    } catch {}
  } catch (err) {
    console.warn(`[Repo Manager] Warning: could not restore embeddings for ${target.name}:`, err.message);
  }

  // Load and copy target summary if exists
  try {
    const sumData = await fs.readFile(repoSummaryFile, "utf-8");
    await fs.writeFile(activeSummaryPath, sumData);
  } catch {
    // If no summary cached for this repo, remove activeSummaryPath so it triggers regeneration
    try {
      await fs.rm(activeSummaryPath);
    } catch {}
  }

  // Update activeRepo.json
  const activeMeta = {
    id: target.id,
    name: target.name,
    githubURL: target.url,
    filesCount: target.filesCount,
    indexedAt: target.indexedAt,
  };
  await fs.writeFile(activeRepoPath, JSON.stringify(activeMeta, null, 2));

  console.log(`[Repo Manager] Successfully switched active repository to: "${target.name}"`);
  return target;
}

/**
 * Deletes a repository from the registry and disk.
 */
export async function deleteRepository(repoId) {
  await initRepoManager();
  let repos = await getRepositories();
  const target = repos.find((r) => r.id === repoId || r.url === repoId);
  if (!target) return repos;

  const wasActive = target.isActive;
  repos = repos.filter((r) => r.id !== target.id);

  // Remove files
  try {
    await fs.rm(path.join(dataDir, `embeddings_${target.id}.json`), { force: true });
    await fs.rm(path.join(dataDir, `summary_${target.id}.json`), { force: true });
  } catch {}

  // If the deleted repo was active, activate the first remaining repo
  if (wasActive && repos.length > 0) {
    repos[0].isActive = true;
    await fs.writeFile(registryPath, JSON.stringify(repos, null, 2));
    await switchActiveRepo(repos[0].id);
  } else {
    await fs.writeFile(registryPath, JSON.stringify(repos, null, 2));
  }

  return repos;
}

