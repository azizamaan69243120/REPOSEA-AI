import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "path";
import fs from "fs/promises";
import { fileURLToPath } from "url";
import searchRepo from "./lib/searchRepo.js";
import indexRepo from "./lib/indexRepo.js";
import askQuestion from "./lib/askQuestion.js";
import summarizeRepo from "./lib/summarizeRepo.js";
import queryCodebase from "./lib/queryCodebase.js";
import completeCodeWithPPC, {
  generatePromptProposals,
  classifyPromptProposals,
} from "./lib/codeCompletionPPC.js";
import { getKeyPoolStatus } from "./lib/geminiClient.js";
import {
  getRepositories,
  getActiveRepo,
  switchActiveRepo,
  deleteRepository,
  createRepoId,
} from "./lib/repoManager.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, ".env") });
dotenv.config({ path: path.resolve(__dirname, "../.env") });

// Prevent unhandled errors or socket timeouts from crashing the server
process.on("uncaughtException", (err) => {
  console.error("Uncaught exception caught:", err.message);
});
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled promise rejection caught:", reason?.message || reason);
});

const frontendPath = path.resolve(__dirname, "../Frontend");
const repoInfoPath = path.resolve(__dirname, "activeRepo.json");
const indexingProgressMap = new Map();

const app = express();

app.use(cors());
app.use(express.json());

// Serve static frontend files
app.use(express.static(frontendPath));

// Healthcheck route
app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    message: "RepoSea AI workflow backend is running 🚀",
  });
});

// API Key Pool status (Multi-key status)
app.get("/api/api-status", (req, res) => {
  try {
    const status = getKeyPoolStatus();
    res.json(status);
  } catch (error) {
    console.error("Error in /api/api-status:", error);
    res.status(500).json({ error: error.message });
  }
});

// GET currently active indexed repository info
app.get("/api/active-repo", async (req, res) => {
  try {
    const active = await getActiveRepo();
    if (active) {
      const canonicalUrl = active.githubURL || active.url || active.name;
      return res.json({
        ...active,
        name: active.name || (canonicalUrl ? canonicalUrl.split("/").slice(-2).join("/") : "Active Codebase"),
        url: canonicalUrl,
        githubURL: canonicalUrl,
      });
    }
    const data = await fs.readFile(repoInfoPath, "utf-8");
    const parsed = JSON.parse(data);
    res.json({
      ...parsed,
      name: parsed.name || (parsed.githubURL ? parsed.githubURL.split("/").slice(-2).join("/") : "RepoSea AI"),
      url: parsed.githubURL || parsed.url,
      githubURL: parsed.githubURL || parsed.url,
    });
  } catch {
    res.json({
      name: "RepoSea AI",
      url: "https://github.com/ARSHADAZEEM-21/RepoSea",
      githubURL: "https://github.com/ARSHADAZEEM-21/RepoSea",
      filesCount: 14,
      indexedAt: null,
    });
  }
});

// GET all connected repositories in registry
app.get("/api/repositories", async (req, res) => {
  try {
    const repos = await getRepositories();
    res.json({
      count: repos.length,
      repositories: repos,
    });
  } catch (error) {
    console.error("Error in GET /api/repositories:", error);
    res.status(500).json({ error: error.message });
  }
});

// POST switch the active repository
app.post("/api/switch-repo", async (req, res) => {
  try {
    const { repoId, url } = req.body;
    const target = repoId || url;
    if (!target) {
      return res.status(400).json({ error: "Missing required field: repoId or url" });
    }

    console.log(`[POST /api/switch-repo] Switching active repository to: ${target}`);
    const switched = await switchActiveRepo(target);
    const allRepos = await getRepositories();

    res.json({
      message: `Successfully switched to ${switched.name}`,
      activeRepository: switched,
      repositories: allRepos,
    });
  } catch (error) {
    console.error("Error in /api/switch-repo:", error);
    res.status(404).json({ error: error.message });
  }
});

// DELETE remove a repository from registry
app.delete("/api/repository/:id", async (req, res) => {
  try {
    const repoId = req.params.id;
    console.log(`[DELETE /api/repository/${repoId}] Deleting repository...`);
    const remaining = await deleteRepository(repoId);
    const currentActive = await getActiveRepo();

    res.json({
      message: "Repository removed successfully",
      repositories: remaining,
      activeRepository: currentActive,
    });
  } catch (error) {
    console.error("Error in DELETE /api/repository/:id:", error);
    res.status(500).json({ error: error.message });
  }
});

// Step 2, 2A, 2B, 3, 4: POST /search
app.post("/search", async (req, res) => {
  try {
    const { query, githubToken } = req.body;

    if (!query || !query.trim()) {
      return res.status(400).json({
        error: "Missing required field: query (Enter a keyword or GitHub URL)",
      });
    }

    console.log(`[POST /search] Routing input: "${query}"`);
    const searchData = await searchRepo(query, githubToken);

    res.json({
      message: "Search completed successfully",
      ...searchData,
    });
  } catch (error) {
    console.error("Error in /search:", error);
    res.status(500).json({
      error: "Search failed",
      details: error.message,
    });
  }
});

// Live indexing progress polling endpoint
app.get("/api/index-progress", (req, res) => {
  const url = req.query.url ? String(req.query.url) : "";
  const jobId = url ? createRepoId(url) : "latest";
  const progress = indexingProgressMap.get(jobId) || indexingProgressMap.get("latest") || null;
  res.json({ progress });
});

// Step 6 & 7: POST /add-repo
app.post("/add-repo", async (req, res) => {
  const { githubURL, githubToken, force } = req.body || {};
  if (!githubURL || !String(githubURL).trim()) {
    return res.status(400).json({
      error: "Missing required field: githubURL",
    });
  }

  const jobId = createRepoId(githubURL);
  const updateProgress = (progress) => {
    const payload = { ...progress, url: githubURL, status: "running", updatedAt: Date.now() };
    indexingProgressMap.set(jobId, payload);
    indexingProgressMap.set("latest", payload);
  };

  try {
    updateProgress({ step: 1, percent: 8, detail: `Starting indexing for ${githubURL}...` });
    console.log(`[POST /add-repo] Starting indexing pipeline for: ${githubURL}`);

    const pipelineResult = await indexRepo(githubURL, githubToken, !!force, updateProgress);

    const donePayload = {
      step: 5,
      percent: 100,
      detail: `Indexed ${pipelineResult.filesIndexed} files!`,
      status: "completed",
      updatedAt: Date.now(),
    };
    indexingProgressMap.set(jobId, donePayload);
    indexingProgressMap.set("latest", donePayload);

    // Asynchronously pre-generate the repository summary in the background
    setTimeout(() => {
      summarizeRepo(true).catch((e) =>
        console.warn("Background summarization notice:", e.message)
      );
    }, 2000);

    res.json({
      message: "Repo indexed successfully ✅, embeddings generated and saved to embeddings.json",
      ...pipelineResult,
    });
  } catch (error) {
    console.error("Error in /add-repo:", error);
    indexingProgressMap.set(jobId, {
      step: 1,
      percent: 100,
      detail: error.message || "Failed to index repository",
      status: "error",
      updatedAt: Date.now(),
    });
    res.status(500).json({
      error: error.message || "Failed to index repository",
      details: error.message,
    });
  }
});

// Repository Summarization endpoints (15-Section Comprehensive Technical Analysis)
app.post("/summarize-repo", async (req, res) => {
  try {
    const { forceRefresh, repoId } = req.body || {};
    console.log(`[POST /summarize-repo] Generating 15-section repository summary (repoId: ${repoId || 'active'}, forceRefresh: ${!!forceRefresh})...`);
    const summary = await summarizeRepo(!!forceRefresh, repoId);
    res.json({
      message: "15-section repository summary generated successfully",
      summary,
    });
  } catch (error) {
    console.error("Error in /summarize-repo:", error);
    res.status(500).json({
      error: "Failed to generate repository summary",
      details: error.message,
    });
  }
});

app.get("/api/repo-summary", async (req, res) => {
  try {
    const repoId = req.query.repoId || null;
    const summary = await summarizeRepo(false, repoId);
    res.json({
      message: "Repository summary loaded successfully",
      summary,
    });
  } catch (error) {
    res.status(404).json({
      error: "No summary available yet. Please index a repository first.",
      details: error.message,
    });
  }
});

// Semantic Code Search: POST /semantic-search
app.post("/semantic-search", async (req, res) => {
  try {
    const { query } = req.body;

    if (!query || !query.trim()) {
      return res.status(400).json({
        error: "Missing required field: query (Enter a natural-language search query)",
      });
    }

    console.log(`[POST /semantic-search] Executing semantic search for: "${query}"`);
    const matches = await queryCodebase(query);

    const results = matches.map((item) => ({
      fileName: item.fileName,
      similarityScore: item.similarityScore,
      similarityPercent: Math.round(item.similarityScore * 100),
      fileSummary: item.fileSummary || "Code implementation file.",
      sourceCodeSnippet: item.sourceCode ? item.sourceCode.slice(0, 600) : "",
      fullSourceCode: item.sourceCode || "",
    }));

    res.json({
      message: "Semantic search completed successfully",
      query: query.trim(),
      totalMatches: results.length,
      results,
    });
  } catch (error) {
    console.error("Error in /semantic-search:", error);
    res.status(500).json({
      error: "Failed to perform semantic search",
      details: error.message,
    });
  }
});

// Step 8: POST /ask-question
app.post("/ask-question", async (req, res) => {
  try {
    const { userQuery } = req.body;

    if (!userQuery) {
      return res.status(400).json({
        error: "Missing required field: userQuery",
      });
    }

    console.log(`[POST /ask-question] Processing user question: "${userQuery}"`);
    const { AI_Summary, relevantFiles, modelUsed, keyUsed } = await askQuestion(userQuery);

    res.json({
      message: "Query answer generated successfully",
      AI_Summary,
      relevantFiles,
      modelUsed,
      keyUsed,
      pipeline: [
        { stage: "1. Embed Query", status: "completed" },
        { stage: "2. Retrieve Relevant Chunks", status: "completed", matches: relevantFiles.length },
        { stage: "3. Send Context to LLM", status: "completed" },
        { stage: "4. Generate Answer", status: "completed" },
      ],
    });
  } catch (error) {
    console.error("Error in /ask-question:", error);
    res.status(500).json({
      error: "Failed to answer question",
      details: error.message,
    });
  }
});

// Step 9: POST /api/code-complete (Prompt Proposal Classifier & Code Completion Pipeline)
app.post("/api/code-complete", async (req, res) => {
  try {
    const { query, repoId } = req.body;
    if (!query || !String(query).trim()) {
      return res.status(400).json({
        error: "Missing required field: query (Enter the code or feature to complete)",
      });
    }

    console.log(`[POST /api/code-complete] Running PPC Code Completion for: "${query}"`);
    const result = await completeCodeWithPPC(String(query).trim(), { repoId });

    res.json({
      message: "Code completion generated successfully with Prompt Proposal Classifier (PPC)",
      ...result,
    });
  } catch (error) {
    console.error("Error in /api/code-complete:", error);
    res.status(500).json({
      error: "Failed to complete code",
      details: error.message,
    });
  }
});

// POST /api/prompt-proposals (Stage 1 inspector)
app.post("/api/prompt-proposals", async (req, res) => {
  try {
    const { query } = req.body;
    if (!query || !String(query).trim()) {
      return res.status(400).json({ error: "Missing required field: query" });
    }
    const result = await generatePromptProposals(String(query).trim());
    res.json(result);
  } catch (error) {
    console.error("Error in /api/prompt-proposals:", error);
    res.status(500).json({ error: error.message });
  }
});

// POST /api/classify-proposals (Stage 1 & 2 inspector)
app.post("/api/classify-proposals", async (req, res) => {
  try {
    const { query } = req.body;
    if (!query || !String(query).trim()) {
      return res.status(400).json({ error: "Missing required field: query" });
    }
    const proposalsResult = await generatePromptProposals(String(query).trim());
    const ppcResult = classifyPromptProposals(proposalsResult.proposals, String(query).trim());
    res.json({
      query,
      proposals: proposalsResult.proposals,
      classification: ppcResult,
    });
  } catch (error) {
    console.error("Error in /api/classify-proposals:", error);
    res.status(500).json({ error: error.message });
  }
});

// HTML Page Routes
app.get("/overview", (req, res) => res.sendFile(path.join(frontendPath, "overview.html")));
app.get("/repositories", (req, res) => res.sendFile(path.join(frontendPath, "repositories.html")));
app.get("/search", (req, res) => res.sendFile(path.join(frontendPath, "search.html")));
app.get("/chat", (req, res) => res.sendFile(path.join(frontendPath, "index.html")));
app.get("/complete", (req, res) => res.redirect("/search?mode=complete"));

// Fallback to serve frontend for client navigation
app.use((req, res, next) => {
  const isApiRoute =
    req.path.startsWith("/api") ||
    req.path === "/search" ||
    req.path === "/add-repo" ||
    req.path === "/semantic-search" ||
    req.path === "/ask-question" ||
    req.path === "/summarize-repo";

  if (isApiRoute) {
    return res.status(404).json({ error: `API route not found: ${req.method} ${req.path}` });
  }

  if (req.method === "GET") {
    return res.sendFile(path.join(frontendPath, "index.html"));
  }
  next();
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => {
  console.log(`\n======================================================`);
  console.log(`🚀 RepoSea AI Server running with Multi-API Gemini Pool`);
  console.log(`🌐 Web App & API: http://localhost:${PORT}`);
  console.log(`======================================================\n`);
});
