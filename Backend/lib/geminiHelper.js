import {
  generateContentWithFallback,
  embedContentWithFallback,
  embedBatchWithFallback,
  ai as defaultAi,
} from "./geminiClient.js";

export const ai = defaultAi;

/**
 * Executes a generateContent request using the multi-key rotating pool
 * and resilient model fallbacks.
 */
export async function generateContentWithRetry(promptOrContents, customModel = null) {
  const result = await generateContentWithFallback({ contents: promptOrContents });
  return result.text;
}

/**
 * Generates an embedding vector using the multi-key rotating pool.
 */
export async function embedContentWithRetry(text) {
  return await embedContentWithFallback(text);
}

/**
 * Generates embedding vectors for multiple texts in a batch API call.
 */
export async function embedBatchWithRetry(texts) {
  return await embedBatchWithFallback(texts);
}
