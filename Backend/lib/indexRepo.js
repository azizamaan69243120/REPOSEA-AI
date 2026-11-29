import loadGithubRepo, { parseRepoUrl } from "./github-loader.js";
import { generateBatchDocSummaries } from "./generateDocSummary.js";
import { embedSummariesBatch } from "./embedSummary.js";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { saveIndexedRepository, getRepositories, switchActiveRepo, createRepoId } from "./repoManager.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoDataDir = path.resolve(__dirname, "../repos_data");
const SUMMARY_BATCH_SIZE = 5;
const SUMMARY_BATCH_CONCURRENCY = 4;

/**
 * Runs async worker tasks over an array with bounded concurrency.
 */
async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const idx = nextIndex++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

export default async function indexRepo(githubURL, githubToken, force = false, onProgress = null) {
  const parsed = parseRepoUrl(githubURL);
  const canonicalUrl = parsed ? `https://github.com/${parsed.owner}/${parsed.repo}` : githubURL;

  const reportProgress = (step, percent, detail, extra = {}) => {
    if (typeof onProgress === "function") {
      onProgress({ step, percent, detail, ...extra });
    }
  };

  // Check if this repository is already in our repository registry with valid embeddings
  if (!force) {
    try {
      const repos = await getRepositories();
      const targetId = createRepoId(canonicalUrl);
      const existingRepo = repos.find(
        (r) => r.url.toLowerCase() === canonicalUrl.toLowerCase() || r.id === targetId
      );
      if (existingRepo && existingRepo.filesCount > 0) {
        const cachedEmbeddingsPath = path.join(repoDataDir, `embeddings_${existingRepo.id}.json`);
        const existingRaw = await fs.readFile(cachedEmbeddingsPath, "utf-8");
        const existing = JSON.parse(existingRaw);

        if (Array.isArray(existing) && existing.length > 0) {
          console.log(`[Multi-Repo Cache Hit] Switching to already indexed repository: ${existingRepo.name} (${existing.length} files)`);
          reportProgress(5, 100, `Loaded ${existing.length} cached files for ${existingRepo.name}`);
          await switchActiveRepo(existingRepo.id);
          return {
            repository: existingRepo.url,
            filesIndexed: existing.length,
            cached: true,
            stages: [
              { name: "1. Clone Repository", status: "completed", detail: "Repository files ready" },
              { name: "2. Filter Files", status: "completed", detail: "Binaries excluded" },
              { name: "3. Parse Content", status: "completed", detail: `Parsed content for ${existing.length} files` },
              { name: "4. Generate Embeddings", status: "completed", detail: "Vector embeddings loaded" },
              { name: "5. Store Vectors", status: "completed", detail: "Ready in vector store" },
            ],
            files: existing.map((r) => ({ fileName: r.fileName, summary: r.summary })),
          };
        }
      }
    } catch (err) {
      console.warn("Cache check skipped:", err.message);
    }
  }

  const startTime = Date.now();
  reportProgress(1, 10, `Cloning repository ${canonicalUrl}...`);
  console.log(`\n--- [Pipeline 1/5] Loading GitHub repository: ${canonicalUrl} ---`);

  const docsArray = await loadGithubRepo(canonicalUrl, githubToken, (p) => {
    if (p?.stage === 1) reportProgress(1, 18, p.detail);
    if (p?.stage === 2) reportProgress(2, 30, p.detail);
  });

  if (!Array.isArray(docsArray) || docsArray.length === 0) {
    throw new Error(
      "No valid code files could be loaded from the repository. Please verify the URL or provide a GitHub Access Token."
    );
  }

  // Cap to top 25 prioritized files for fast, high-signal indexing
  const targetDocs = docsArray.slice(0, 25);
  console.log(`--- [Pipeline 2/5 & 3/5] Filtered and selected ${targetDocs.length} code & doc files ---`);
  reportProgress(3, 35, `Selected ${targetDocs.length} key files. Summarizing in parallel...`, {
    filesDone: 0,
    filesTotal: targetDocs.length,
  });

  // Step 3: Generate technical summaries in batches of 5 concurrently across the multi-key pool
  const batches = [];
  for (let i = 0; i < targetDocs.length; i += SUMMARY_BATCH_SIZE) {
    batches.push(targetDocs.slice(i, i + SUMMARY_BATCH_SIZE));
  }

  let summariesDone = 0;
  const batchResults = await mapWithConcurrency(batches, SUMMARY_BATCH_CONCURRENCY, async (batch) => {
    const batchSummaries = await generateBatchDocSummaries(batch);
    summariesDone += batch.length;
    const pct = 35 + Math.round((summariesDone / targetDocs.length) * 40);
    const lastFile = batch[batch.length - 1]?.metadata?.source || "";
    reportProgress(3, pct, `Summarizing code files (${summariesDone}/${targetDocs.length}): ${lastFile}`, {
      filesDone: summariesDone,
      filesTotal: targetDocs.length,
    });
    return batchSummaries;
  });

  const summaries = batchResults.flat();

  // Step 4: Batch-generate vector embeddings for all selected files at once
  reportProgress(4, 82, `Generating 3072-dim semantic embeddings for ${targetDocs.length} files...`);
  console.log(`--- [Pipeline 4/5] Batch-embedding ${targetDocs.length} files... ---`);

  const embeddingTexts = targetDocs.map((doc, i) => {
    const fileName = doc.metadata?.source || `file_${i + 1}`;
    return `${fileName}\n${summaries[i]}\n${(doc.pageContent || "").slice(0, 1500)}`;
  });

  const embeddings = await embedSummariesBatch(embeddingTexts);

  const result = targetDocs.map((doc, i) => ({
    summary: summaries[i],
    embeddings: embeddings[i],
    sourceCode: typeof doc.pageContent === "string" ? doc.pageContent.slice(0, 25000) : "",
    fileName: doc.metadata?.source || `file_${i + 1}`,
  }));

  if (result.length === 0) {
    throw new Error("Failed to index repository files.");
  }

  // Step 5: Store vectors and metadata in active files and repository registry
  reportProgress(5, 94, `Saving ${result.length} vectors to storage...`);
  const repoMeta = {
    githubURL: canonicalUrl,
    filesCount: result.length,
    indexedAt: new Date().toISOString(),
  };

  await saveIndexedRepository(repoMeta, result, null);

  const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
  reportProgress(5, 100, `Indexed ${result.length} files in ${elapsedSec}s!`);
  console.log(`--- [Pipeline 5/5] Stored ${result.length} vector embeddings for ${canonicalUrl} in ${elapsedSec}s ---\n`);

  return {
    repository: canonicalUrl,
    filesIndexed: result.length,
    elapsedSeconds: Number(elapsedSec),
    stages: [
      { name: "1. Clone Repository", status: "completed", detail: `Loaded ${docsArray.length} files from repository` },
      { name: "2. Filter Files", status: "completed", detail: "Excluded non-code, binaries, and generated files" },
      { name: "3. Parse Content", status: "completed", detail: `Summarized ${result.length} selected files` },
      { name: "4. Generate Embeddings", status: "completed", detail: "Generated batch semantic vector embeddings" },
      { name: "5. Store Vectors", status: "completed", detail: `Saved vector embeddings in ${elapsedSec}s` },
    ],
    files: result.map((r) => ({ fileName: r.fileName, summary: r.summary })),
  };
}
