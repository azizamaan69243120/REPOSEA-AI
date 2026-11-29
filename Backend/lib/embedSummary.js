import { embedContentWithRetry, embedBatchWithRetry } from "./geminiHelper.js";

export default async function embedSummary(docSummary) {
  return await embedContentWithRetry(docSummary);
}

export async function embedSummariesBatch(texts) {
  return await embedBatchWithRetry(texts);
}
