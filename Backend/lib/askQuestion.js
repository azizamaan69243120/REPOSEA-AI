import queryCodebase from "./queryCodebase.js";
import { generateContentWithFallback } from "./geminiClient.js";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { getActiveRepo } from "./repoManager.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const summaryCachePath = path.resolve(__dirname, "../repoSummary.json");

export default async function askQuestion(userQuery) {
  // Step 1: Query codebase vectors for top relevant files
  const relevantFiles = await queryCodebase(userQuery);

  // Step 2: Retrieve active repository context
  let repoName = "Current Repository";
  let repoUrl = "";
  let totalFiles = 0;
  try {
    const active = await getActiveRepo();
    if (active) {
      repoName = active.name || active.githubURL.split("/").slice(-2).join("/");
      repoUrl = active.url || active.githubURL;
      totalFiles = active.filesCount || 0;
    }
  } catch { }

  // Step 3: Check if an architectural summary is available to provide macro context
  let macroOverview = "";
  try {
    const sumData = JSON.parse(await fs.readFile(summaryCachePath, "utf-8"));
    if (sumData && (sumData.simpleExplanation || sumData.projectOverview)) {
      macroOverview = sumData.simpleExplanation || sumData.projectOverview;
    }
  } catch { }

  // Step 4: Build code context block from matching files
  let codeContext = "";
  if (relevantFiles && relevantFiles.length > 0) {
    relevantFiles.forEach((fileObj, index) => {
      codeContext += `\n--- [Match ${index + 1}] File: ${fileObj.fileName} (Relevance Score: ${Math.round((fileObj.similarityScore || 0) * 100)}%) ---\n`;
      if (fileObj.fileSummary) {
        codeContext += `Summary: ${fileObj.fileSummary}\n`;
      }
      codeContext += `Source Code:\n\`\`\`\n${fileObj.sourceCode}\n\`\`\`\n`;
    });
  } else {
    codeContext = "No specific code chunks crossed the similarity threshold, but codebase files are indexed.";
  }

  // Step 5: Formulate the expert mentor prompt
  const prompt = `You are RepoSea AI, an expert Senior Software Architect and technical mentor pair-programming with a developer.
Your mission is to provide an answer that is **DEEPLY INFORMATIVE & TECHNICALLY DETAILED**, yet **SIMPLE, CRYSTAL CLEAR, AND EASY TO UNDERSTAND**.

AUDIENCE & TONE:
- Write for a software engineer, student, or team member who wants to understand how this code works quickly without getting lost in unnecessary jargon.
- If you use technical concepts (e.g., "AST", "vector embedding", "reverse engineering", "middleware", "disassembly"), explain what they mean in 1 simple sentence.

ACTIVE CODEBASE CONTEXT:
Repository: ${repoName} (${repoUrl})
Indexed Files: ${totalFiles}
${macroOverview ? `High-Level Project Context: ${macroOverview}` : ""}

RETRIEVED CODE CONTEXT:
${codeContext}

USER'S QUESTION:
"${userQuery}"

STRICT ANSWER FORMAT (USE THIS STRUCTURE IN CLEAN MARKDOWN):
Your answer MUST follow this clear, readable structure:

### Summary (In Simple Words)
Give a direct, plain-English summary answering the user's question in 2-3 clear sentences. No beating around the bush.

### How It Works (Step-by-Step)
Provide an informative, numbered step-by-step breakdown explaining how this feature, concept, or flow works in the codebase. Walk through the logic chronologically.

### Key Files & Code Explanation
Highlight the exact files from the context that handle this:
- **File Name**: Explain what this file is responsible for.
- Show relevant code snippets or function signatures using markdown code blocks with syntax highlighting.
- Explain what the specific lines/functions do in plain, simple English.

### Practical Takeaway & Usage
Give an actionable takeaway, practical tip, command example, or note on how this component connects to the rest of the project.

GROUNDING RULES:
- Ground your answers in the provided codebase context.
- If a specific file or feature isn't found in the retrieved context, explain what is available or suggest which part of the codebase would handle it.`;

  try {
    const { text, modelUsed, keyUsed } = await generateContentWithFallback({ contents: prompt });

    return {
      AI_Summary: text || "No response generated.",
      relevantFiles: relevantFiles.map((f) => f.fileName),
      modelUsed,
      keyUsed,
      repoName,
    };
  } catch (error) {
    console.error("Error generating question answer:", error.message);
    throw error;
  }
}
