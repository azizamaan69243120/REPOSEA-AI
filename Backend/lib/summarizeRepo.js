import advancedSummarizeRepo from "./advancedSummarizer.js";

/**
 * Summarize Repository Entrypoint.
 * Delegates to the advanced 15-section technical summarization pipeline,
 * ensuring all 15 required sections are generated, persisted, and cached.
 */
export default async function summarizeRepo(forceRefresh = false, repoId = null, onProgress = null) {
  return await advancedSummarizeRepo(repoId, forceRefresh, onProgress);
}
