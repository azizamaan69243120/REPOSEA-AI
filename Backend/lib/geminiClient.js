import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const REQUEST_TIMEOUT_MS = 20000;

// Gather all configured API keys from environment variables
function initKeyPool() {
  const envKeys = [
    process.env.GEMINI_API_KEY_1,
    process.env.GEMINI_API_KEY_2,
    process.env.GEMINI_API_KEY_3,
    process.env.GEMINI_API_KEY_4,
    process.env.GEMINI_API_KEY,
    process.env.GEMINI_API_KEY_ASK_QUESTION,
    process.env.GEMINI_API_KEY_QUERY,
  ].filter(Boolean);

  // Deduplicate keys
  const uniqueKeys = [...new Set(envKeys)];

  return uniqueKeys.map((key, index) => ({
    id: index + 1,
    key: key,
    preview: key.slice(0, 14) + "...",
    client: new GoogleGenAI({
      apiKey: key,
      httpOptions: { timeout: REQUEST_TIMEOUT_MS },
    }),
    failures: 0,
    lastUsed: 0,
    cooldownUntil: 0,
  }));
}

const keyPool = initKeyPool();
let currentKeyIndex = 0;
const modelCooldowns = new Map();

/**
 * Returns the next available key client using Round-Robin load balancing,
 * skipping keys currently in cooldown when healthy keys are available.
 */
function getNextClient() {
  if (keyPool.length === 0) return null;
  const now = Date.now();
  for (let i = 0; i < keyPool.length; i++) {
    const idx = (currentKeyIndex + i) % keyPool.length;
    if (keyPool[idx].cooldownUntil <= now) {
      currentKeyIndex = (idx + 1) % keyPool.length;
      keyPool[idx].lastUsed = now;
      return keyPool[idx];
    }
  }
  const item = keyPool[currentKeyIndex % keyPool.length];
  currentKeyIndex = (currentKeyIndex + 1) % keyPool.length;
  item.lastUsed = now;
  return item;
}

// Active supported models in preference order (fast models first)
const CANDIDATE_MODELS = [
  process.env.GEMINI_MODEL,
  "gemini-flash-lite-latest",
  "gemini-3.1-flash-lite",
  "gemini-flash-latest",
].filter(Boolean);

export const FALLBACK_MODELS = [...new Set(CANDIDATE_MODELS)];

// Active embedding models (gemini-embedding-001 supports true batching & 3072 dims)
const CANDIDATE_EMBED_MODELS = [
  "gemini-embedding-001",
  process.env.GEMINI_EMBEDDING_MODEL,
  "gemini-embedding-2",
].filter(Boolean);

export const FALLBACK_EMBED_MODELS = [...new Set(CANDIDATE_EMBED_MODELS)];

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function withTimeout(promise, ms, label) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * Deterministic normalized fallback vector (dimension 3072 matching gemini-embedding-001)
 * Ensures indexing & search never halt if all APIs or models are unreachable.
 */
export function generateFallbackEmbedding(text, dimension = 3072) {
  const vector = new Array(dimension).fill(0);
  const words = (text || "").toLowerCase().match(/\b[a-z0-9_\-\.]{2,}\b/g) || ["code", "file"];

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    let hash = 0;
    for (let c = 0; c < word.length; c++) {
      hash = (hash << 5) - hash + word.charCodeAt(c);
      hash |= 0;
    }
    const index = Math.abs(hash) % dimension;
    vector[index] += 1;
  }

  // L2 normalize
  let sumSq = 0;
  for (let i = 0; i < dimension; i++) sumSq += vector[i] * vector[i];
  const norm = Math.sqrt(sumSq);
  if (norm > 0) {
    for (let i = 0; i < dimension; i++) vector[i] /= norm;
  }

  return vector;
}

/**
 * Executes generateContent with multi-key rotation, timeouts, cooldowns, and multi-model fallback.
 */
export async function generateContentWithFallback({ contents, config = {}, timeoutMs = REQUEST_TIMEOUT_MS }) {
  if (keyPool.length === 0) {
    throw new Error("No Gemini API keys configured. Set GEMINI_API_KEY_1 in Backend/.env.");
  }
  let lastError = null;
  const now = Date.now();

  const orderedModels = [
    ...FALLBACK_MODELS.filter((m) => (modelCooldowns.get(m) || 0) <= now),
    ...FALLBACK_MODELS.filter((m) => (modelCooldowns.get(m) || 0) > now),
  ];

  // Try candidate models
  for (const modelName of orderedModels) {
    let modelNotFoundCount = 0;
    const triedKeyIds = new Set();

    // Try across distinct keys in pool, skipping cooled-down keys unless none left
    for (let keyAttempt = 0; keyAttempt < keyPool.length; keyAttempt++) {
      const keyItem = getNextClient();
      if (triedKeyIds.has(keyItem.id)) continue;
      triedKeyIds.add(keyItem.id);

      const pairKey = `${modelName}:${keyItem.id}`;
      if ((modelCooldowns.get(pairKey) || 0) > Date.now() && triedKeyIds.size < keyPool.length) {
        continue;
      }

      try {
        console.log(`[Gemini API] Generating using model "${modelName}" on Key #${keyItem.id} (${keyItem.preview})...`);
        const response = await withTimeout(
          keyItem.client.models.generateContent({
            model: modelName,
            contents: contents,
            config: config,
          }),
          timeoutMs,
          `generateContent(${modelName})`
        );

        if (response && (response.text || typeof response.text === "string")) {
          keyItem.failures = 0;
          keyItem.cooldownUntil = 0;
          modelCooldowns.delete(modelName);
          modelCooldowns.delete(pairKey);
          return {
            text: response.text,
            modelUsed: modelName,
            keyUsed: keyItem.id,
          };
        }
      } catch (err) {
        lastError = err;
        keyItem.failures++;
        const errMsg = err.message || "";
        const isQuotaOrRate =
          errMsg.includes("429") ||
          errMsg.includes("quota") ||
          errMsg.includes("RESOURCE_EXHAUSTED");
        const isUnavailable =
          errMsg.includes("503") ||
          errMsg.includes("504") ||
          errMsg.includes("Deadline") ||
          errMsg.includes("high demand") ||
          errMsg.includes("UNAVAILABLE");
        const isAuth =
          errMsg.includes("401") ||
          errMsg.includes("403") ||
          errMsg.includes("API_KEY_INVALID");
        const isNotFound = errMsg.includes("404") || errMsg.includes("not found");

        console.warn(
          `[Gemini Notice]: Key #${keyItem.id} on model "${modelName}" failed (${errMsg.slice(0, 90)}). Switching to next...`
        );

        if (isAuth) {
          keyItem.cooldownUntil = Date.now() + 60000;
          continue;
        }
        if (isQuotaOrRate) {
          keyItem.cooldownUntil = Date.now() + 20000;
          modelCooldowns.set(pairKey, Date.now() + 30000);
          continue;
        }
        if (isUnavailable) {
          modelCooldowns.set(modelName, Date.now() + 30000);
          break; // Move straight to next model instead of retrying all keys on a 503 model
        }
        if (isNotFound) {
          modelNotFoundCount++;
          if (modelNotFoundCount >= 1) {
            modelCooldowns.set(modelName, Date.now() + 300000);
            break;
          }
        }
      }
    }
  }

  throw lastError || new Error("All Gemini API keys and model candidates are temporarily unavailable.");
}

/**
 * Embeds a single text with multi-key rotation, fallback models, and deterministic fallback vector.
 */
export async function embedContentWithFallback(text) {
  const cleanText = (text || "").slice(0, 2500);

  for (const modelName of FALLBACK_EMBED_MODELS) {
    if ((modelCooldowns.get(`emb:${modelName}`) || 0) > Date.now()) continue;

    for (let keyAttempt = 0; keyAttempt < keyPool.length; keyAttempt++) {
      const keyItem = getNextClient();
      try {
        const response = await withTimeout(
          keyItem.client.models.embedContent({
            model: modelName,
            contents: cleanText,
          }),
          REQUEST_TIMEOUT_MS,
          `embedContent(${modelName})`
        );

        if (response.embeddings && response.embeddings[0]?.values) {
          keyItem.failures = 0;
          return response.embeddings[0].values;
        }
      } catch (err) {
        const errMsg = err.message || "";
        console.warn(`[Embedding Notice]: Key #${keyItem.id} on model "${modelName}": ${errMsg.slice(0, 70)}`);
        if (errMsg.includes("404") || errMsg.includes("not found")) {
          modelCooldowns.set(`emb:${modelName}`, Date.now() + 300000);
          break;
        }
        if (errMsg.includes("503") || errMsg.includes("UNAVAILABLE")) {
          modelCooldowns.set(`emb:${modelName}`, Date.now() + 30000);
          break;
        }
      }
    }
  }

  // Graceful deterministic fallback
  console.warn("[Embedding Notice]: Using deterministic fallback vector (3072 dims)");
  return generateFallbackEmbedding(cleanText);
}

/**
 * Embeds multiple texts in batch API calls for fast indexing,
 * falling back to concurrent single embeds if batching fails.
 */
export async function embedBatchWithFallback(texts) {
  if (!Array.isArray(texts) || texts.length === 0) return [];
  const cleaned = texts.map((t) => (t || "").slice(0, 2500));

  for (const modelName of FALLBACK_EMBED_MODELS) {
    if ((modelCooldowns.get(`emb:${modelName}`) || 0) > Date.now()) continue;

    for (let keyAttempt = 0; keyAttempt < keyPool.length; keyAttempt++) {
      const keyItem = getNextClient();
      try {
        const response = await withTimeout(
          keyItem.client.models.embedContent({
            model: modelName,
            contents: cleaned,
          }),
          REQUEST_TIMEOUT_MS,
          `embedBatch(${modelName})`
        );

        if (
          Array.isArray(response.embeddings) &&
          response.embeddings.length === cleaned.length &&
          response.embeddings.every((e) => Array.isArray(e?.values) && e.values.length > 0)
        ) {
          keyItem.failures = 0;
          return response.embeddings.map((e) => e.values);
        }
      } catch (err) {
        const errMsg = err.message || "";
        console.warn(`[Batch Embedding Notice]: Key #${keyItem.id} on "${modelName}": ${errMsg.slice(0, 70)}`);
        if (errMsg.includes("404") || errMsg.includes("not found")) {
          modelCooldowns.set(`emb:${modelName}`, Date.now() + 300000);
          break;
        }
        if (errMsg.includes("503") || errMsg.includes("UNAVAILABLE")) {
          modelCooldowns.set(`emb:${modelName}`, Date.now() + 30000);
          break;
        }
      }
    }
  }

  // Fallback to concurrent single embeddings
  console.warn("[Batch Embedding Notice]: Falling back to concurrent single-item embeddings");
  return Promise.all(cleaned.map((t) => embedContentWithFallback(t)));
}

/**
 * Returns API pool health status and diagnostics
 */
export function getKeyPoolStatus() {
  return {
    status: keyPool.length > 0 ? "healthy" : "unconfigured",
    totalKeys: keyPool.length,
    activeKeys: keyPool.filter((k) => k.failures < 3).length,
    keys: keyPool.map((k) => ({
      id: k.id,
      preview: k.preview,
      failures: k.failures,
      healthy: k.failures < 3,
    })),
    generationModels: FALLBACK_MODELS,
    embeddingModels: FALLBACK_EMBED_MODELS,
    primaryModel: FALLBACK_MODELS[0],
    primaryEmbeddingModel: FALLBACK_EMBED_MODELS[0],
  };
}

// Single default client instance for backward compatibility
export const ai = keyPool[0]?.client || null;
