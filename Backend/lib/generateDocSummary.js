import { generateContentWithRetry } from "./geminiHelper.js";

export default async function generateDocSummary(doc) {
  const sourceName = doc.metadata?.source || "unknown file";
  console.log(`Generating summary for: ${sourceName}...`);

  const rawContent = typeof doc.pageContent === "string" ? doc.pageContent : "";
  const code = rawContent.slice(0, 10000); // Limit to 10000 characters

  const prompt = [
    `You are an intelligent senior software engineer onboarding junior developers onto a project.`,
    `Explain the purpose of the ${sourceName} file based on the code below:
---
${code}
---
Provide a concise summary of no more than 80 words explaining what this code does. Avoid boilerplate greetings.`,
  ];

  try {
    const text = await generateContentWithRetry(prompt);
    console.log("Summary Generated for: ", sourceName);
    return text || `Summary for ${sourceName}`;
  } catch (error) {
    console.error(`Error generating summary for ${sourceName}:`, error.message);
    return `File ${sourceName}: Code module within repository.`;
  }
}

/**
 * Summarizes a small batch of files (e.g. 5 files) in a single Gemini call
 * to slash API latency and avoid per-key RPM rate limits.
 * Falls back to individual file summaries if JSON parsing fails.
 */
export async function generateBatchDocSummaries(docs) {
  if (!Array.isArray(docs) || docs.length === 0) return [];
  if (docs.length === 1) return [await generateDocSummary(docs[0])];

  const fileBlocks = docs
    .map((doc, idx) => {
      const sourceName = doc.metadata?.source || `file_${idx + 1}`;
      const code = (typeof doc.pageContent === "string" ? doc.pageContent : "").slice(0, 1800);
      return `[FILE ${idx}] ${sourceName}\n\`\`\`\n${code}\n\`\`\``;
    })
    .join("\n\n");

  const prompt = `You are a senior software engineer summarizing repository files.
For each of the ${docs.length} files below, write a concise 2-3 sentence (under 70 words) technical summary explaining its purpose and key logic.

${fileBlocks}

Return ONLY a valid JSON array of strings of length ${docs.length} in exact index order (index 0 to ${docs.length - 1}), with no markdown fences or extra text.`;

  try {
    const raw = await generateContentWithRetry(prompt);
    let clean = (raw || "").trim().replace(/^```json\s*/im, "").replace(/^```\s*/im, "").replace(/\s*```$/m, "").trim();
    const start = clean.indexOf("[");
    const end = clean.lastIndexOf("]");
    if (start !== -1 && end > start) {
      clean = clean.slice(start, end + 1);
    }
    const parsed = JSON.parse(clean);
    if (Array.isArray(parsed) && parsed.length === docs.length) {
      return parsed.map((s, i) =>
        typeof s === "string" && s.trim()
          ? s.trim()
          : `File ${docs[i].metadata?.source || `file_${i + 1}`}: Code module within repository.`
      );
    }
  } catch (err) {
    console.warn(`[Batch Summary Notice]: ${err.message}. Falling back to per-file summaries for this batch.`);
  }

  return Promise.all(docs.map((doc) => generateDocSummary(doc)));
}
