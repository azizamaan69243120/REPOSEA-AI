import dotenv from "dotenv";
import { generateContentWithFallback } from "./geminiClient.js";

dotenv.config();

/**
 * Parses user input to determine if it is a GitHub repository URL or a keyword.
 */
function parseInputType(input) {
  const trimmed = input.trim();
  const githubUrlRegex = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^\/\s]+)\/([^\/\s#?]+)/i;
  const match = trimmed.match(githubUrlRegex);

  if (match) {
    let repoName = match[2];
    if (repoName.endsWith(".git")) {
      repoName = repoName.slice(0, -4);
    }
    return {
      isUrl: true,
      owner: match[1],
      repo: repoName,
      canonicalUrl: `https://github.com/${match[1]}/${repoName}`,
    };
  }

  // Also match shorthand "owner/repo"
  const shorthandRegex = /^([a-zA-Z0-9_\-\.]+)\/([a-zA-Z0-9_\-\.]+)$/;
  const shortMatch = trimmed.match(shorthandRegex);
  if (shortMatch && !trimmed.includes(" ")) {
    return {
      isUrl: true,
      owner: shortMatch[1],
      repo: shortMatch[2],
      canonicalUrl: `https://github.com/${shortMatch[1]}/${shortMatch[2]}`,
    };
  }

  return {
    isUrl: false,
    keyword: trimmed,
  };
}

/**
 * 2B. Direct Repository URL Import
 * Fetches repository metadata directly from GitHub API.
 */
async function fetchDirectRepo(owner, repo, token) {
  const headers = {
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "RepoSea-AI-App",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(`Repository "${owner}/${repo}" was not found on GitHub or is private.`);
    }
    if (response.status === 403) {
      throw new Error(`GitHub API rate limit exceeded. Provide a GitHub Access Token in settings.`);
    }
    throw new Error(`GitHub API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  return [{
    name: data.name,
    fullName: data.full_name,
    owner: data.owner?.login || owner,
    avatar: data.owner?.avatar_url || "",
    description: data.description || "No description provided.",
    stars: data.stargazers_count || 0,
    forks: data.forks_count || 0,
    language: data.language || "Unknown",
    url: data.html_url,
    defaultBranch: data.default_branch || "main",
    relevanceSummary: "Direct URL import: Selected repository.",
  }];
}

const LANGUAGE_ALIASES = {
  c: "C",
  "c language": "C",
  "c++": "C++",
  cpp: "C++",
  "c++ language": "C++",
  "cpp language": "C++",
  python: "Python",
  py: "Python",
  javascript: "JavaScript",
  js: "JavaScript",
  typescript: "TypeScript",
  ts: "TypeScript",
  java: "Java",
  go: "Go",
  golang: "Go",
  rust: "Rust",
  ruby: "Ruby",
  php: "PHP",
  "c#": "C#",
  csharp: "C#",
  swift: "Swift",
  kotlin: "Kotlin",
  dart: "Dart",
  r: "R",
  scala: "Scala",
  shell: "Shell",
  bash: "Shell",
  html: "HTML",
  css: "CSS",
};

/**
 * Converts natural-language or bare language queries (e.g. "C", "C++ language",
 * "C OR C++", "python project") into accurate GitHub Search qualifiers while
 * leaving general multi-word topic queries untouched.
 */
function buildGitHubSearchQuery(rawKeyword) {
  const trimmed = rawKeyword.trim();
  const normalized = trimmed
    .toLowerCase()
    .replace(/^(?:give|show|find|search|get)\s+(?:me\s+)?(?:the\s+)?/i, "")
    .replace(/^(?:projects?|repositor(?:y|ies)|repos?|code)\s+(?:on|in|for|of)\s+/i, "")
    .replace(/\b(?:languages?|lang|projects?|repositor(?:y|ies)|repos?)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) {
    return trimmed;
  }

  // Split multi-language expressions like "c or c++", "c / c++", "python, js"
  const parts = normalized
    .split(/\s*(?:\bor\b|\band\b|,|\/)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length > 0 && parts.every((p) => LANGUAGE_ALIASES[p])) {
    const qualifiers = [...new Set(parts.map((p) => `language:${LANGUAGE_ALIASES[p]}`))];
    return `${qualifiers.join(" ")} stars:>50`;
  }

  return trimmed;
}

/**
 * 2A. Keyword Search
 * Searches matching repositories on GitHub.
 */
async function searchRepositoriesByKeyword(keyword, token) {
  const headers = {
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "RepoSea-AI-App",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const runGitHubQuery = async (q) => {
    const endpoint = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=6`;
    const response = await fetch(endpoint, { headers });

    if (!response.ok) {
      if (response.status === 403 || response.status === 429) {
        throw new Error(`GitHub API rate limit exceeded. Provide a GitHub Access Token.`);
      }
      throw new Error(`GitHub search failed: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    return data.items || [];
  };

  const smartQuery = buildGitHubSearchQuery(keyword);
  let items = await runGitHubQuery(smartQuery);

  // Fall back to the raw keyword if the qualified query returned nothing
  if (items.length === 0 && smartQuery !== keyword.trim()) {
    items = await runGitHubQuery(keyword.trim());
  }

  return items.map((item) => ({
    name: item.name,
    fullName: item.full_name,
    owner: item.owner?.login || "unknown",
    avatar: item.owner?.avatar_url || "",
    description: item.description || "No description provided.",
    stars: item.stargazers_count || 0,
    forks: item.forks_count || 0,
    language: item.language || "Unknown",
    url: item.html_url,
    defaultBranch: item.default_branch || "main",
    relevanceSummary: "",
  }));
}

/**
 * 3. LangChain / Gemini Ranking
 * Interprets user intent, ranks candidate repositories, and generates short relevance summaries.
 */
async function rankRepositoriesWithAI(query, repositories) {
  if (!repositories || repositories.length <= 1) {
    return repositories;
  }

  try {
    const repoListPrompt = repositories.map((r, i) => 
      `[${i}] ${r.fullName} (${r.language}, ⭐${r.stars}): ${r.description}`
    ).join("\n");

    const prompt = `You are an AI ranking assistant. The user searched for: "${query}".
Here are candidate GitHub repositories:
${repoListPrompt}

Analyze the user's intent, rank the candidates from most relevant to least relevant, and write a concise 1-sentence relevance summary for each.
Respond ONLY with a valid JSON array of objects in this exact format, with no extra text or markdown wrappers:
[
  {
    "index": 0,
    "relevanceSummary": "Detailed relevance explanation in one sentence."
  }
]`;

    const result = await generateContentWithFallback({ contents: prompt });
    const text = result.text?.trim() || "";
    let cleanJson = text.replace(/^```json\s*/im, "").replace(/^```\s*/im, "").replace(/\s*```$/m, "").trim();
    const firstBracket = cleanJson.indexOf("[");
    const lastBracket = cleanJson.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
      cleanJson = cleanJson.slice(firstBracket, lastBracket + 1);
    }
    const rankedData = JSON.parse(cleanJson);

    const rankedRepos = [];
    for (const item of rankedData) {
      if (typeof item.index === "number" && repositories[item.index]) {
        const repo = { ...repositories[item.index] };
        if (item.relevanceSummary) {
          repo.relevanceSummary = item.relevanceSummary;
        }
        rankedRepos.push(repo);
      }
    }

    // Append any unranked candidates
    for (let i = 0; i < repositories.length; i++) {
      if (!rankedRepos.some((r) => r.fullName === repositories[i].fullName)) {
        rankedRepos.push(repositories[i]);
      }
    }

    return rankedRepos;
  } catch (error) {
    console.warn("AI ranking fallback (using GitHub star order):", error.message);
    return repositories;
  }
}

/**
 * Main search function implementing Steps 2, 2A, 2B, 3, 4 of the workflow
 */
export default async function searchRepo(query, token) {
  if (!query || typeof query !== "string" || !query.trim()) {
    throw new Error("Search query or repository URL is required.");
  }

  const effectiveToken = token || process.env.GITHUB_TOKEN;
  const parsed = parseInputType(query);
  let results = [];
  let inputType = "keyword";

  if (parsed.isUrl) {
    inputType = "direct_url";
    results = await fetchDirectRepo(parsed.owner, parsed.repo, effectiveToken);
  } else {
    inputType = "keyword";
    const rawResults = await searchRepositoriesByKeyword(parsed.keyword, effectiveToken);
    if (rawResults.length > 0) {
      results = await rankRepositoriesWithAI(parsed.keyword, rawResults);
    }
  }

  return {
    inputType,
    query: query.trim(),
    results,
  };
}
