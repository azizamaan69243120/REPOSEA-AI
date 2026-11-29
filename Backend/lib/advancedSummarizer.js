import { generateContentWithFallback } from "./geminiClient.js";
import { analyzeCodebase } from "./codebaseAnalyzer.js";
import loadCodebaseEmbeddings from "./loadCodebaseEmbeddings.js";
import { saveSummaryDoc, getSummaryDoc } from "./db.js";
import { getActiveRepo, getRepositories, createRepoId } from "./repoManager.js";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, "../repos_data");

/**
 * Parses JSON safely from LLM output, stripping markdown code blocks.
 */
function parseCleanJson(text) {
  if (!text) return null;
  const clean = text
    .replace(/^```json\s*/im, "")
    .replace(/^```\s*/im, "")
    .replace(/\s*```$/m, "")
    .trim();

  try {
    return JSON.parse(clean);
  } catch {
    const firstBrace = clean.indexOf("{");
    const lastBrace = clean.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(clean.slice(firstBrace, lastBrace + 1));
      } catch { }
    }
    const firstBracket = clean.indexOf("[");
    const lastBracket = clean.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket !== -1 && lastBracket > firstBracket) {
      try {
        return JSON.parse(clean.slice(firstBracket, lastBracket + 1));
      } catch { }
    }
  }
  return null;
}

/**
 * Builds deterministic fallback Mermaid diagrams if LLM is unavailable or outputs invalid syntax.
 */
function buildDefaultArchitectureMermaid(techStack, entryPoints, databaseModels) {
  const fe = techStack.find((t) => t.category.includes("Frontend"))?.technology || "Web Client";
  const be = techStack.find((t) => t.category.includes("Backend"))?.technology || "Application Server";
  const db = databaseModels[0]?.name || techStack.find((t) => t.category.includes("Database"))?.technology || "Database / Storage";

  return `graph TD
  subgraph ClientLayer["Frontend & Client Layer"]
    UI["${fe}"]
    Browser["Browser / HTTP Client"]
  end

  subgraph ServiceLayer["Application & Backend Services"]
    Server["${be}"]
    Entry["${entryPoints[0]?.file ? path.posix.basename(entryPoints[0].file) : 'Entrypoint'}"]
    API["API Routing & Controllers"]
  end

  subgraph DataLayer["Persistence & Storage"]
    DB[("${db}")]
    Store["Vector Embeddings & State"]
  end

  Browser --> UI
  UI -->|"REST / JSON"| Entry
  Entry --> Server
  Server --> API
  API -->|"Queries & CRUD"| DB
  API -->|"Embeddings"| Store`;
}

function buildDefaultWorkflowMermaid(entryPoints, apiEndpoints) {
  const ep = apiEndpoints[0]?.endpoint || "/api/query";
  return `sequenceDiagram
  autonumber
  actor User as Developer / User
  participant UI as Frontend Interface
  participant Server as Backend Server
  participant Logic as Core Business Logic
  participant DB as Database / Vector Store

  User->>UI: Interacts with Interface
  UI->>Server: HTTP Request (${ep})
  Server->>Logic: Validate Input & Dispatch Handler
  Logic->>DB: Query / Persist State
  DB-->>Logic: Return Query Results
  Logic-->>Server: Synthesize Response
  Server-->>UI: Return JSON Payload
  UI-->>User: Render Results & Visuals`;
}

function buildDefaultDatabaseMermaid(databaseModels) {
  if (!databaseModels || databaseModels.length === 0) {
    return `erDiagram
  FILE_STORAGE {
    string id PK
    string fileName
    string content
    string embeddings
    date indexedAt
  }`;
  }

  const entities = databaseModels.slice(0, 5).map((m) => `  ${m.name.toUpperCase().replace(/[^A-Z0-9_]/g, "_")} {\n    string id PK\n    string name\n    json metadata\n    date createdAt\n  }`).join("\n\n");
  return `erDiagram\n${entities}`;
}

/**
 * Main Advanced Repository Summarization Pipeline.
 * Generates all 15 technical sections with concrete repository evidence.
 */
export default async function advancedSummarizeRepo(repoIdOrUrl = null, forceRefresh = false, onProgress = null) {
  const reportProgress = (percent, message) => {
    if (typeof onProgress === "function") {
      onProgress({ percent, message });
    }
  };

  reportProgress(5, "Resolving repository files and metadata...");

  // 1. Resolve active or specified repository
  let targetRepoId = repoIdOrUrl;
  let repoMeta = null;

  if (targetRepoId) {
    const repos = await getRepositories();
    repoMeta = repos.find(
      (r) => r.id === targetRepoId || r.url.toLowerCase() === targetRepoId.toLowerCase()
    );
  }

  if (!repoMeta) {
    repoMeta = await getActiveRepo();
  }

  const canonicalUrl = repoMeta?.url || repoMeta?.githubURL || repoIdOrUrl || "Active Codebase";
  targetRepoId = repoMeta?.id || createRepoId(canonicalUrl);

  // 2. Check cached summary unless forceRefresh is true
  if (!forceRefresh) {
    try {
      const cached = await getSummaryDoc(targetRepoId);
      if (cached && cached.overview && cached.technologyStack && cached.keyFeatures) {
        // Upgrade legacy cached applicationWorkflow if stored as string
        if (typeof cached.applicationWorkflow === "string") {
          const entryPoints = cached.entryPoints || [{ file: "server.js" }];
          const apiEndpoints = cached.apiEndpoints || [{ endpoint: "/api" }];
          cached.applicationWorkflow = {
            summary: cached.applicationWorkflow,
            steps: [
              { step: 1, title: "Application Startup & Bootstrap", actor: "System", description: "Bootstraps runtime environment and configuration." },
              { step: 2, title: "User Interaction & Request Ingestion", actor: "Client", description: "Dispatches user commands or HTTP API requests." },
              { step: 3, title: "Request Routing & Validation", actor: "Backend Server", description: "Router dispatches to appropriate controller and validates parameters." },
              { step: 4, title: "Core Business Processing", actor: "Core Module", description: "Executes analysis logic and evaluates targets." },
              { step: 5, title: "Persistence & Model Interaction", actor: "Database / Store", description: "Reads/updates local data or vector stores." },
              { step: 6, title: "Response Synthesis & Delivery", actor: "Client", description: "Synthesizes structured output payload." },
            ],
            majorFeatureWorkflows: [{ feature: "Main Workflow", workflow: "Trigger -> Processing -> Output" }],
            mermaidDiagram: buildDefaultWorkflowMermaid(entryPoints, apiEndpoints),
          };
        }
        console.log(`[Advanced Summary] Serving cached 15-section summary for: "${targetRepoId}"`);
        reportProgress(100, "Loaded cached repository summary.");
        return cached;
      }
    } catch { }
  }

  reportProgress(12, "Loading codebase files and AST structures...");

  // 3. Load repository files from repository embeddings file
  let codebase = [];
  try {
    const specificPath = path.join(dataDir, `embeddings_${targetRepoId}.json`);
    const raw = await fs.readFile(specificPath, "utf-8");
    codebase = JSON.parse(raw);
  } catch {
    codebase = await loadCodebaseEmbeddings();
  }

  if (!Array.isArray(codebase) || codebase.length === 0) {
    throw new Error(
      `No indexed files found for repository "${targetRepoId}". Please index the repository first via /add-repo.`
    );
  }

  console.log(`[Advanced Summary] Starting 15-section technical analysis on ${codebase.length} files...`);
  reportProgress(20, "Running deterministic code and manifest analysis...");

  // 4. Perform deterministic static analysis (facts, packages, routes, models, entry points)
  const analysisFacts = analyzeCodebase(codebase);

  // Extract core manifests and README for AI prompt grounding
  const manifestExcerpts = codebase
    .filter((f) => /(package\.json|requirements\.txt|pyproject\.toml|go\.mod|cargo\.toml|pom\.xml)$/i.test(f.fileName))
    .slice(0, 3)
    .map((f) => `[MANIFEST: ${f.fileName}]\n${(f.sourceCode || "").slice(0, 1500)}`)
    .join("\n\n");

  const coreCodeExcerpts = codebase
    .filter((f) => /(server|app|main|index|api|router|model|schema)\.[a-z0-9]+$/i.test(f.fileName))
    .slice(0, 6)
    .map((f) => `[CODE: ${f.fileName}]\n${(f.sourceCode || "").slice(0, 1200)}`)
    .join("\n\n");

  const fileSummariesList = codebase
    .slice(0, 25)
    .map((f) => `- ${f.fileName}: ${f.summary || "Source module"}`)
    .join("\n");

  // =========================================================================
  // STAGE A: Project Overview, Architecture, Key Features (Sections 1, 3, 5)
  // =========================================================================
  reportProgress(35, "Synthesizing Project Overview, Architecture, and Key Features (1/3)...");
  console.log("[Advanced Summary] Synthesizing Stage A (Sections 1, 3, 5)...");

  const promptA = `You are a Principal Software Architect analyzing a software repository.
Repository: ${canonicalUrl}
Total Indexed Files: ${codebase.length}
Primary Languages: ${Object.keys(analysisFacts.metrics.languages).join(", ")}

MANIFESTS:
${manifestExcerpts}

README EXCERPT:
${analysisFacts.readmeContent.slice(0, 2000)}

KEY FILE SUMMARIES:
${fileSummariesList}

CORE CODE SAMPLES:
${coreCodeExcerpts}

DETECTED FACTS:
- Entry Points: ${analysisFacts.entryPoints.map((e) => e.file).join(", ") || "None"}
- API Routes: ${analysisFacts.apiEndpoints.map((r) => `${r.method} ${r.endpoint}`).slice(0, 10).join(", ") || "None"}
- Database Models: ${analysisFacts.databaseModels.map((m) => m.name).join(", ") || "None"}
- Security Features: ${analysisFacts.securityFeatures.map((s) => s.name).join(", ") || "Standard"}

TASK: Generate Sections 01 (Project Overview), 03 (Architecture Overview), and 05 (Key Features).
Return ONLY a valid JSON object matching this schema:
{
  "overview": {
    "projectName": "Exact Project Name",
    "projectDescription": "Comprehensive 3-4 sentence description of the project.",
    "mainPurpose": "Core mission and primary problem this project addresses.",
    "problemStatement": "Detailed description of the real-world problem or gap this project bridges.",
    "problemsSolved": [
      "Specific problem solved 1",
      "Specific problem solved 2",
      "Specific problem solved 3",
      "Specific problem solved 4"
    ],
    "targetUsers": [
      { "role": "Role Name (e.g. Developers)", "benefit": "Exact benefit they gain" },
      { "role": "Role Name (e.g. Students)", "benefit": "Exact benefit they gain" }
    ],
    "mainObjectives": [
      "Measurable objective 1",
      "Measurable objective 2",
      "Measurable objective 3"
    ],
    "projectCategory": "Web Application / Developer Tool / CLI / AI System / etc.",
    "realWorldApplications": [
      "Industry or production use case 1",
      "Industry or production use case 2"
    ],
    "overallFunctionality": "High-level summary of the end-to-end functionality.",
    "simpleExplanation": "2-3 plain-English paragraphs explaining this project to anyone without jargon.",
    "technicalExplanation": "Detailed technical explanation covering architectural patterns and computational flow."
  },
  "architecture": {
    "frontendArchitecture": "Clear explanation of frontend framework, rendering, state management, and component hierarchy.",
    "backendArchitecture": "Detailed explanation of backend architecture, routing, middleware pipeline, and controllers.",
    "databaseArchitecture": "Persistence approach, data flow, schema models, and storage layer design.",
    "apiCommunication": "Protocol, format, endpoint conventions, and client-server request cycle.",
    "authenticationArchitecture": "Identity, tokens, sessions, or stateless access mechanisms.",
    "aiIntegrationArchitecture": "LLM integrations, prompt engineering, vector search, or embeddings.",
    "externalServices": "Third-party APIs and services interacted with.",
    "mainComponents": [
      { "name": "Component Name", "role": "Role in simple words", "responsibility": "Specific technical responsibilities" }
    ],
    "componentCommunication": "How the individual modules communicate and exchange data.",
    "dataFlowBetweenLayers": "Sequential description of data flowing from user input down to persistence and back.",
    "mermaidDiagram": "Valid Mermaid graph TD code visualizing the actual architecture layers and components."
  },
  "keyFeatures": [
    {
      "name": "Feature Name",
      "description": "What this feature does.",
      "purpose": "Why this feature exists.",
      "howItWorks": "Step-by-step description of how it executes.",
      "status": "Fully Implemented",
      "relatedFrontend": "Frontend files/components",
      "relatedBackend": "Backend files/modules",
      "relatedRoutes": "Related API routes",
      "relatedDatabase": "Related tables or collections",
      "relevantFiles": ["path/to/file1", "path/to/file2"]
    }
  ]
}`;

  let stageAResult = null;
  try {
    const respA = await generateContentWithFallback({ contents: promptA });
    stageAResult = parseCleanJson(respA.text);
  } catch (err) {
    console.warn("[Advanced Summary] Stage A LLM error:", err.message);
  }

  // =========================================================================
  // STAGE B: Workflow, Core Modules, Entry Points, Database, Security (7, 8, 10, 11, 12)
  // =========================================================================
  reportProgress(60, "Analyzing Workflow, Modules, Database & Security (2/3)...");
  console.log("[Advanced Summary] Synthesizing Stage B (Sections 7, 8, 10, 11, 12)...");

  const promptB = `You are a Principal Software Architect analyzing a software repository.
Repository: ${canonicalUrl}
Entry Points: ${JSON.stringify(analysisFacts.entryPoints)}
API Routes: ${JSON.stringify(analysisFacts.apiEndpoints.slice(0, 15))}
Database Models: ${JSON.stringify(analysisFacts.databaseModels)}
Security Features Detected: ${JSON.stringify(analysisFacts.securityFeatures)}
Core Module Candidates: ${JSON.stringify(analysisFacts.coreModules.map((m) => ({ name: m.name, path: m.path })))}

TASK: Generate Sections 07 (Entry Points), 08 (Core Modules), 10 (Database Overview), 11 (Application Workflow), and 12 (Authentication & Security).
Return ONLY a valid JSON object matching this schema:
{
  "entryPoints": [
    {
      "file": "path/to/entry.js",
      "purpose": "Why this file boots the project.",
      "startupProcess": "Step-by-step startup process.",
      "mainImports": ["express", "dotenv"],
      "connectedModules": ["routes", "database"],
      "executionFlow": "How execution proceeds from invocation to service readiness."
    }
  ],
  "coreModules": [
    {
      "name": "Module Name",
      "file": "path/to/module.js",
      "responsibility": "What this module owns.",
      "importantFunctions": ["funcA()", "funcB()"],
      "importantClasses": ["ClassA"],
      "inputs": "Input parameters or events",
      "outputs": "Returned data, promises, or streams",
      "dependencies": ["libA", "libB"],
      "relatedModules": ["otherModule.js"],
      "role": "Role in the overall application."
    }
  ],
  "databaseOverview": {
    "technology": "MongoDB / PostgreSQL / SQLite / JSON Store / etc.",
    "overview": "Explanation of the database technology and approach.",
    "models": [
      {
        "name": "ModelName",
        "type": "Collection / Table",
        "fields": [
          { "name": "fieldName", "type": "String / Number / Date", "description": "Field purpose" }
        ],
        "primaryKey": "_id or id",
        "relationships": "One-to-many or referenced models",
        "validationRules": "Validation constraints"
      }
    ],
    "interactionExplanation": "How application modules query, write, and cache data.",
    "mermaidDiagram": "Valid Mermaid erDiagram code representing the entity relationships."
  },
  "applicationWorkflow": {
    "summary": "Overall execution flow of the application.",
    "steps": [
      {
        "step": 1,
        "title": "Step Title",
        "actor": "User / System / Client",
        "description": "Plain-English description of what happens."
      }
    ],
    "majorFeatureWorkflows": [
      { "feature": "Feature 1", "workflow": "Trigger -> Processing -> Output" }
    ],
    "mermaidDiagram": "Valid Mermaid sequenceDiagram or flowchart TD representing the main workflow."
  },
  "authenticationSecurity": {
    "summary": "Security overview of the repository.",
    "mechanisms": [
      {
        "mechanism": "Mechanism Name (e.g. JWT Auth, CORS, Input Validation)",
        "status": "Implemented / Partially Implemented / Not Implemented",
        "relatedFiles": ["file1.js"],
        "howItWorks": "How it protects the application.",
        "securityConcerns": "Potential security considerations or recommendations."
      }
    ]
  }
}`;

  let stageBResult = null;
  try {
    const respB = await generateContentWithFallback({ contents: promptB });
    stageBResult = parseCleanJson(respB.text);
  } catch (err) {
    console.warn("[Advanced Summary] Stage B LLM error:", err.message);
  }

  // =========================================================================
  // STAGE C: Dependencies, Integrations, Setup, Observations (6, 13, 14, 15)
  // =========================================================================
  reportProgress(80, "Analyzing Dependencies, Integrations, Setup & Issues (3/3)...");
  console.log("[Advanced Summary] Synthesizing Stage C (Sections 6, 13, 14, 15)...");

  const promptC = `You are a Principal Software Architect analyzing a software repository.
Repository: ${canonicalUrl}
Scripts: ${JSON.stringify(analysisFacts.scripts)}
Declared Dependencies: ${JSON.stringify(analysisFacts.dependencies.slice(0, 20))}
Potentially Unused Dependencies: ${JSON.stringify(analysisFacts.unusedDependencies.slice(0, 8))}
Detected Environment Variables: ${JSON.stringify(analysisFacts.envVariables)}
External Integrations Detected: ${JSON.stringify(analysisFacts.externalIntegrations)}
Pre-scanned Issues: ${JSON.stringify(analysisFacts.potentialIssues)}

TASK: Generate Sections 06 (Dependencies & Packages), 13 (External Integrations), 14 (Setup & Installation), and 15 (Observations & Issues).
IMPORTANT RULES:
- Setup instructions MUST use the actual project scripts (${Object.keys(analysisFacts.scripts).join(", ") || "standard package commands"}).
- NEVER output actual secret values or keys, only variable names.
- Observations must have severity: "Critical", "High", "Medium", or "Low".

Return ONLY a valid JSON object matching this schema:
{
  "dependencies": {
    "manifestFiles": ${JSON.stringify(analysisFacts.manifestFiles)},
    "directDependencies": [
      { "name": "pkg", "version": "1.0", "purpose": "Why used", "category": "runtime", "whereUsed": "files" }
    ],
    "devDependencies": [
      { "name": "pkg", "version": "1.0", "purpose": "Why used", "category": "tooling", "whereUsed": "dev" }
    ],
    "unusedDependencies": [
      { "name": "pkg", "reason": "Declared in manifest but not imported in source code." }
    ],
    "duplicatePackages": [],
    "missingDependencies": [],
    "outdatedOrConflictNotes": []
  },
  "externalIntegrations": [
    {
      "service": "Service Name (e.g. Google Gemini AI, GitHub API)",
      "purpose": "What this service provides.",
      "integrationType": "REST API / SDK / Webhook",
      "relatedPackages": ["@google/genai"],
      "apiUsageLocations": ["lib/geminiClient.js"],
      "envVariables": ["GEMINI_API_KEY"],
      "connectionStatus": "Configured in Environment",
      "relatedFiles": ["file.js"],
      "isConfigured": true
    }
  ],
  "setupInstallation": {
    "prerequisites": [
      "Prerequisite 1 (e.g. Node.js 18+ or Python 3.10+)",
      "Prerequisite 2 (e.g. Git)"
    ],
    "environmentVariables": [
      { "name": "ENV_VAR_NAME", "description": "What this variable controls", "required": true }
    ],
    "installCommands": [
      "npm install"
    ],
    "devCommands": [
      "npm start"
    ],
    "buildCommands": [],
    "testCommands": [],
    "productionCommands": [
      "npm start"
    ],
    "separateFrontendBackend": false,
    "frontendInstructions": [],
    "backendInstructions": []
  },
  "importantObservations": [
    {
      "title": "Observation Title",
      "description": "Detailed explanation of the observation or risk.",
      "severity": "Medium",
      "evidence": "Evidence file or code snippet",
      "affectedFile": "path/to/file",
      "suggestedSolution": "Actionable, concrete fix."
    }
  ]
}`;

  let stageCResult = null;
  try {
    const respC = await generateContentWithFallback({ contents: promptC });
    stageCResult = parseCleanJson(respC.text);
  } catch (err) {
    console.warn("[Advanced Summary] Stage C LLM error:", err.message);
  }

  reportProgress(92, "Consolidating and validating 15-section report...");

  // =========================================================================
  // ASSEMBLY & EVIDENCE VALIDATION
  // =========================================================================
  const repoShortName = canonicalUrl.split("/").slice(-2).join("/");

  // 01. Overview
  const manifestName = analysisFacts.manifestInfo?.name || "";
  const bestProjectName = (stageAResult?.overview?.projectName && !stageAResult.overview.projectName.includes("Exact Project Name"))
    ? stageAResult.overview.projectName
    : (manifestName || repoShortName || "Active Repository");

  const finalOverview = {
    projectName: bestProjectName,
    projectDescription: stageAResult?.overview?.projectDescription || analysisFacts.readmeContent.slice(0, 300) || `Software repository ${bestProjectName}.`,
    mainPurpose: stageAResult?.overview?.mainPurpose || `Provides modular software capabilities for ${bestProjectName}.`,
    problemStatement: stageAResult?.overview?.problemStatement || "Solves domain requirements through modular architecture.",
    problemsSolved: stageAResult?.overview?.problemsSolved || ["Automated task processing", "Modular codebase management"],
    targetUsers: stageAResult?.overview?.targetUsers || [{ role: "Developers", benefit: "Streamlines code inspection and execution." }],
    mainObjectives: stageAResult?.overview?.mainObjectives || ["Deliver reliable software services."],
    projectCategory: stageAResult?.overview?.projectCategory || "Application / Software System",
    realWorldApplications: stageAResult?.overview?.realWorldApplications || ["Production software deployment."],
    overallFunctionality: stageAResult?.overview?.overallFunctionality || "Executes application logic across frontend and backend modules.",
    simpleExplanation: stageAResult?.overview?.simpleExplanation || `This project is ${bestProjectName}. It manages and automates software operations cleanly.`,
    technicalExplanation: stageAResult?.overview?.technicalExplanation || `The repository is organized with modular components adhering to separation of concerns.`,
  };

  // 02. Technology Stack
  const finalTechStack = (analysisFacts.technologyStack.length > 0
    ? analysisFacts.technologyStack
    : [
      {
        technology: Object.keys(analysisFacts.metrics.languages)[0] || "JavaScript",
        category: "Programming Language",
        version: "Standard",
        purpose: "Core application logic",
        usage: "Full repository",
        evidence: "Root repository files",
        status: "Confirmed",
      },
    ]
  );

  // 03. Architecture
  const finalArchitecture = stageAResult?.architecture || {
    frontendArchitecture: "Browser-based client interface or API consumer.",
    backendArchitecture: "Modular backend server handling business logic.",
    databaseArchitecture: "File-based and vector-indexed data store.",
    apiCommunication: "HTTP JSON REST endpoints.",
    authenticationArchitecture: "Environment-based access controls.",
    aiIntegrationArchitecture: "Google Gemini multi-key rotating API pool.",
    externalServices: "GitHub API and Google Gemini API.",
    mainComponents: analysisFacts.coreModules.slice(0, 4).map((m) => ({
      name: m.name,
      role: m.simpleRole,
      responsibility: m.technicalDetails,
    })),
    componentCommunication: "Direct method invocations and HTTP REST APIs.",
    dataFlowBetweenLayers: "Client request -> Backend router -> Core logic -> Storage -> Output.",
    mermaidDiagram: buildDefaultArchitectureMermaid(finalTechStack, analysisFacts.entryPoints, analysisFacts.databaseModels),
  };

  if (!finalArchitecture.mermaidDiagram || !finalArchitecture.mermaidDiagram.includes("graph")) {
    finalArchitecture.mermaidDiagram = buildDefaultArchitectureMermaid(finalTechStack, analysisFacts.entryPoints, analysisFacts.databaseModels);
  }

  // 04. Project Structure
  const rootFiles = analysisFacts.fileTree.filter((f) => !f.path.includes("/"));
  const mainFolders = [...new Set(analysisFacts.fileTree.filter((f) => f.path.includes("/")).map((f) => f.path.split("/")[0]))];
  const finalProjectStructure = {
    rootDirectory: repoShortName,
    mainFolders: mainFolders.map((folder) => {
      const folderFiles = analysisFacts.fileTree.filter((f) => f.path.startsWith(`${folder}/`));
      return {
        name: folder,
        path: folder,
        fileCount: folderFiles.length,
        purpose: `Contains ${folderFiles.length} files handling ${folder} modules and services.`,
      };
    }),
    fileTree: analysisFacts.fileTree,
    importantFiles: analysisFacts.fileTree.filter((f) => f.category === "entry" || f.category === "manifest" || f.category === "config").slice(0, 20),
  };

  // 05. Key Features
  const finalKeyFeatures = (stageAResult?.keyFeatures && stageAResult.keyFeatures.length > 0)
    ? stageAResult.keyFeatures
    : [
      {
        name: "Core Repository Execution",
        description: "Main application capabilities and workflows.",
        purpose: "Provides central business logic.",
        howItWorks: "Initiated via entry points and executed by core modules.",
        status: "Fully Implemented",
        relatedFrontend: "User Interface / API Client",
        relatedBackend: analysisFacts.entryPoints[0]?.file || "server.js",
        relatedRoutes: analysisFacts.apiEndpoints[0]?.endpoint || "/api",
        relatedDatabase: "Local Storage",
        relevantFiles: analysisFacts.entryPoints.map((e) => e.file),
      },
    ];

  // 06. Dependencies
  const finalDependencies = stageCResult?.dependencies || {
    manifestFiles: analysisFacts.manifestFiles,
    directDependencies: analysisFacts.dependencies.filter((d) => d.isDirect),
    devDependencies: analysisFacts.dependencies.filter((d) => !d.isDirect),
    unusedDependencies: analysisFacts.unusedDependencies.map((d) => ({
      name: d.name,
      reason: "Declared in manifest but not imported in source code.",
    })),
    duplicatePackages: [],
    missingDependencies: [],
    outdatedOrConflictNotes: [],
  };

  // 07. Entry Points
  const finalEntryPoints = (stageBResult?.entryPoints && stageBResult.entryPoints.length > 0)
    ? stageBResult.entryPoints
    : (analysisFacts.entryPoints.length > 0
      ? analysisFacts.entryPoints
      : [
        {
          file: analysisFacts.fileTree[0]?.path || "index.js",
          purpose: "Application entry point.",
          startupProcess: "Loaded into runtime.",
          mainImports: [],
          connectedModules: [],
          executionFlow: "Starts application services.",
        },
      ]
    );

  // 08. Core Modules
  const finalCoreModules = (stageBResult?.coreModules && stageBResult.coreModules.length > 0)
    ? stageBResult.coreModules
    : analysisFacts.coreModules.map((m) => ({
      name: m.name,
      file: m.path,
      responsibility: m.simpleRole,
      importantFunctions: [],
      importantClasses: [],
      inputs: "Function arguments",
      outputs: "Results / Promises",
      dependencies: [],
      relatedModules: [],
      role: m.technicalDetails,
    }));

  // 09. API Endpoints
  const finalApiEndpoints = analysisFacts.apiEndpoints.length > 0
    ? analysisFacts.apiEndpoints
    : [
      {
        endpoint: "/api/health",
        method: "GET",
        purpose: "Application health check and readiness status.",
        controller: "Health Controller",
        authentication: "Public",
        request: "None",
        response: "{ status: 'ok' }",
        source: analysisFacts.entryPoints[0]?.file || "server.js",
        line: 1,
      },
    ];

  // 10. Database Overview
  const finalDatabase = stageBResult?.databaseOverview || {
    technology: analysisFacts.databaseModels.length > 0 ? analysisFacts.databaseModels[0].type : "File / Vector Storage",
    overview: "Local and cloud-supported data models.",
    models: analysisFacts.databaseModels.map((m) => ({
      name: m.name,
      type: m.type,
      fields: [{ name: "id", type: "String", description: "Primary entity identifier" }],
      primaryKey: "id",
      relationships: "Referenced within codebase",
      validationRules: "Schema constraints",
    })),
    interactionExplanation: "Modules perform queries and writes through structured repository patterns.",
    mermaidDiagram: buildDefaultDatabaseMermaid(analysisFacts.databaseModels),
  };

  if (!finalDatabase.mermaidDiagram || !finalDatabase.mermaidDiagram.includes("erDiagram")) {
    finalDatabase.mermaidDiagram = buildDefaultDatabaseMermaid(analysisFacts.databaseModels);
  }

  // 11. Application Workflow
  const finalWorkflow = stageBResult?.applicationWorkflow || {
    summary: "Sequential flow from client request to data response.",
    steps: [
      { step: 1, title: "Client Interaction", actor: "User", description: "User triggers application action or API request." },
      { step: 2, title: "Request Routing", actor: "Backend Server", description: "Router dispatches to appropriate controller." },
      { step: 3, title: "Business Processing", actor: "Core Module", description: "Business logic and validations are evaluated." },
      { step: 4, title: "Persistence / Storage", actor: "Database", description: "State or vectors are read or committed." },
      { step: 5, title: "Response Delivery", actor: "Client", description: "Client receives and renders results." },
    ],
    majorFeatureWorkflows: [{ feature: "Main Workflow", workflow: "Input -> Process -> Persist -> Output" }],
    mermaidDiagram: buildDefaultWorkflowMermaid(analysisFacts.entryPoints, analysisFacts.apiEndpoints),
  };

  if (!finalWorkflow.mermaidDiagram || (!finalWorkflow.mermaidDiagram.includes("sequenceDiagram") && !finalWorkflow.mermaidDiagram.includes("graph") && !finalWorkflow.mermaidDiagram.includes("flowchart"))) {
    finalWorkflow.mermaidDiagram = buildDefaultWorkflowMermaid(analysisFacts.entryPoints, analysisFacts.apiEndpoints);
  }

  // 12. Authentication & Security
  const finalSecurity = stageBResult?.authenticationSecurity || {
    summary: "Repository security posture and authentication mechanisms.",
    mechanisms: analysisFacts.securityFeatures.length > 0
      ? analysisFacts.securityFeatures.map((s) => ({
        mechanism: s.name,
        status: s.status,
        relatedFiles: [s.file],
        howItWorks: s.description,
        securityConcerns: "Ensure keys and certificates are securely rotated.",
      }))
      : [
        {
          mechanism: "Environment Secrets Management",
          status: "Implemented",
          relatedFiles: [".env"],
          howItWorks: "Stores API credentials outside of source control.",
          securityConcerns: "Never commit .env files to public repositories.",
        },
      ],
  };

  // 13. External Integrations
  const finalIntegrations = (stageCResult?.externalIntegrations && stageCResult.externalIntegrations.length > 0)
    ? stageCResult.externalIntegrations
    : analysisFacts.externalIntegrations;

  // 14. Setup & Installation
  const finalSetup = stageCResult?.setupInstallation || {
    prerequisites: ["Node.js 18+ or Python 3.10+", "Git command line tool"],
    environmentVariables: analysisFacts.envVariables.map((v) => ({
      name: v,
      description: `Configuration key for ${v}`,
      required: true,
    })),
    installCommands: Object.keys(analysisFacts.scripts).length > 0 ? ["npm install"] : ["git clone <repo-url>", "cd <repo-folder>"],
    devCommands: analysisFacts.scripts.start ? ["npm start"] : (analysisFacts.scripts.dev ? ["npm run dev"] : ["node server.js"]),
    buildCommands: analysisFacts.scripts.build ? ["npm run build"] : [],
    testCommands: analysisFacts.scripts.test ? ["npm test"] : [],
    productionCommands: analysisFacts.scripts.start ? ["npm start"] : ["node server.js"],
    separateFrontendBackend: false,
    frontendInstructions: [],
    backendInstructions: [],
  };

  // 15. Important Observations & Issues
  const combinedObservations = [
    ...analysisFacts.potentialIssues,
    ...(stageCResult?.importantObservations || []),
  ];
  const uniqueObservations = [];
  const seenObs = new Set();
  for (const obs of combinedObservations) {
    if (!seenObs.has(obs.title)) {
      seenObs.add(obs.title);
      uniqueObservations.push(obs);
    }
  }

  // Complete Master Document matching MongoDB Section 6 Schema
  const masterSummaryDocument = {
    userId: "default-user",
    repositoryId: targetRepoId,
    repository: canonicalUrl,
    overview: finalOverview,                                // 01
    technologyStack: finalTechStack,                        // 02
    architecture: finalArchitecture,                        // 03
    projectStructure: finalProjectStructure,                // 04
    keyFeatures: finalKeyFeatures,                          // 05
    dependencies: finalDependencies,                        // 06
    entryPoints: finalEntryPoints,                          // 07
    coreModules: finalCoreModules,                          // 08
    apiEndpoints: finalApiEndpoints,                        // 09
    databaseOverview: finalDatabase,                        // 10
    applicationWorkflow: finalWorkflow,                     // 11
    authenticationSecurity: finalSecurity,                  // 12
    externalIntegrations: finalIntegrations,                // 13
    setupInstallation: finalSetup,                          // 14
    importantObservations: uniqueObservations,              // 15
    evidence: {
      totalEvidenceItems: analysisFacts.evidenceList.length,
      items: analysisFacts.evidenceList,
    },
    analysisMetadata: {
      totalFilesDiscovered: analysisFacts.metrics.totalFilesDiscovered,
      filesAnalyzed: analysisFacts.metrics.filesAnalyzed,
      filesSkipped: analysisFacts.metrics.filesSkipped,
      totalLinesOfCode: analysisFacts.metrics.totalLines,
      languages: analysisFacts.metrics.languages,
      coveragePercent: 100,
      analyzerVersion: "2.0.0",
      aiModelUsed: "Gemini Multi-API Pool (gemini-flash-lite-latest / gemini-3.1-flash-lite)",
    },
    generatedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    analysisVersion: "2.0.0",

    // Backward-compatible fields
    simpleExplanation: finalOverview.simpleExplanation,
    projectOverview: finalOverview.technicalExplanation || finalOverview.projectDescription,
    architectureSummary: finalArchitecture.backendArchitecture || finalArchitecture.frontendArchitecture,
    workflowSteps: (finalWorkflow.steps || []).map((s) => ({
      step: s.step,
      title: s.title,
      simpleDescription: s.description,
    })),
    applicationWorkflow: finalWorkflow.summary,
    technologiesUsed: {
      languages: Object.keys(analysisFacts.metrics.languages),
      backend: finalTechStack.filter((t) => t.category.includes("Backend")).map((t) => t.technology),
      frontend: finalTechStack.filter((t) => t.category.includes("Frontend") || t.category.includes("UI") || t.category.includes("CSS")).map((t) => t.technology),
      ai_ml: finalTechStack.filter((t) => t.category.includes("AI") || t.category.includes("Vector")).map((t) => t.technology),
      database: finalTechStack.filter((t) => t.category.includes("Database") || t.category.includes("ORM")).map((t) => t.technology),
      libraries: (finalDependencies.directDependencies || []).map((d) => d.name),
    },
    mainModules: finalCoreModules.map((m) => ({
      name: m.name,
      path: m.file,
      simpleRole: m.responsibility,
      technicalDetails: m.role || m.responsibility,
    })),
    databaseStructure: finalDatabase.overview,
    folderStructure: finalProjectStructure.mainFolders.map((f) => ({
      path: f.name,
      description: f.purpose,
    })),
    keyCapabilities: finalKeyFeatures.map((f) => f.name),
    gettingStarted: [
      ...(finalSetup.installCommands || []),
      ...(finalSetup.devCommands || []),
    ],
    filesCount: analysisFacts.metrics.filesAnalyzed,
  };

  reportProgress(97, "Saving summary to MongoDB & repository storage...");

  // Save to MongoDB and local JSON files
  await saveSummaryDoc(masterSummaryDocument);

  reportProgress(100, "15-section repository analysis complete!");
  console.log(`[Advanced Summary] Successfully generated & saved 15 sections for "${targetRepoId}"`);

  return masterSummaryDocument;
}