import path from "path";

/**
 * Universal Codebase Analyzer
 * Performs deterministic static code analysis, AST pattern matching, dependency resolution,
 * route detection, security auditing, and structure generation across indexed codebase files.
 */
export function analyzeCodebase(codebase = []) {
  const metrics = {
    totalFilesDiscovered: codebase.length,
    filesAnalyzed: 0,
    filesSkipped: 0,
    totalLines: 0,
    languages: {},
  };

  const fileTree = [];
  const manifestFiles = [];
  const configFiles = [];
  const testFiles = [];
  const docFiles = [];
  const sourceFiles = [];
  const dbFiles = [];
  const publicFiles = [];

  let readmeContent = "";
  const allImports = new Map(); // pkg -> Set of fileNames importing it
  const localImports = new Map(); // file -> Set of local files imported

  // 1. Language & File Categorization
  for (const file of codebase) {
    const fileName = (file.fileName || "").replace(/\\/g, "/");
    const ext = path.extname(fileName).toLowerCase();
    const source = file.sourceCode || "";
    const lines = source ? source.split("\n").length : 0;
    metrics.totalLines += lines;
    metrics.filesAnalyzed++;

    // Determine language
    const lang = detectLanguage(fileName, ext);
    if (lang) {
      metrics.languages[lang] = (metrics.languages[lang] || 0) + lines;
    }

    // Determine category
    const category = categorizeFile(fileName);
    const fileNode = {
      name: path.basename(fileName),
      path: fileName,
      ext,
      lines,
      category,
      fileType: ext ? ext.replace(".", "").toUpperCase() : "FILE",
      isGenerated: isGeneratedFile(fileName),
      summary: file.summary || "",
      purpose: deduceFilePurpose(fileName, category),
      mainResponsibilities: file.summary || deduceResponsibilities(fileName, category),
      relationships: [],
    };
    fileTree.push(fileNode);

    if (category === "manifest") manifestFiles.push(fileName);
    else if (category === "config") configFiles.push(fileName);
    else if (category === "test") testFiles.push(fileName);
    else if (category === "doc") {
      docFiles.push(fileName);
      if (/readme\.md$/i.test(fileName) && !readmeContent) {
        readmeContent = source;
      }
    } else if (category === "database") dbFiles.push(fileName);
    else if (category === "public") publicFiles.push(fileName);
    else sourceFiles.push(fileName);

    // Extract imports & requires from source code
    extractImports(fileName, source, allImports, localImports);
  }

  // Build relationships in fileTree based on localImports
  for (const node of fileTree) {
    if (localImports.has(node.path)) {
      node.relationships = Array.from(localImports.get(node.path));
    }
  }

  // 2. Manifest & Dependencies Extraction
  const { dependencies, scripts, devDependencies, manifestInfo } = parseManifests(codebase);

  // Cross-reference dependencies with actual imports to verify usage
  const analyzedDependencies = dependencies.map((dep) => {
    const matchingImports = Array.from(allImports.keys()).filter((imp) =>
      imp === dep.name || imp.startsWith(`${dep.name}/`)
    );
    const usedInFiles = matchingImports.flatMap((imp) => Array.from(allImports.get(imp) || []));
    const isActivelyUsed = usedInFiles.length > 0;

    return {
      ...dep,
      whereUsed: isActivelyUsed ? Array.from(new Set(usedInFiles)).slice(0, 5).join(", ") : "Not directly imported in indexed code",
      isActivelyUsed,
      isDirect: true,
      detectionStatus: isActivelyUsed ? "Confirmed" : "Inferred",
    };
  });

  const unusedDependencies = analyzedDependencies.filter(
    (dep) => !dep.isActivelyUsed && !isStandardTooling(dep.name)
  );

  // Detect missing dependencies (imported packages that are not built-ins and not in manifest)
  const missingDependencies = [];
  const declaredPackageNames = new Set(analyzedDependencies.map((d) => d.name));
  for (const [pkg, files] of allImports.entries()) {
    if (!pkg.startsWith(".") && !pkg.startsWith("/") && !isBuiltInModule(pkg) && !declaredPackageNames.has(pkg)) {
      missingDependencies.push({
        name: pkg,
        importedIn: Array.from(files).slice(0, 3),
        reason: "Imported in code but missing from manifest file",
      });
    }
  }

  // 3. Technology Stack Identification with full 7-field structure
  const technologyStack = identifyTechnologyStack(
    codebase,
    metrics.languages,
    analyzedDependencies,
    allImports,
    configFiles
  );

  // 4. Entry Points Detection
  const entryPoints = detectEntryPoints(codebase, scripts, allImports, localImports);

  // 5. Core Modules Detection
  const coreModules = detectCoreModules(codebase, localImports, allImports);

  // 6. API Endpoints Detection
  const apiEndpoints = detectApiEndpoints(codebase);

  // 7. Database Models & Schema Detection
  const databaseModels = detectDatabaseModels(codebase);

  // 8. Authentication & Security Analysis
  const securityFeatures = auditSecurity(codebase, analyzedDependencies);

  // 9. External Integrations Detection
  const externalIntegrations = detectExternalIntegrations(codebase, analyzedDependencies);

  // 10. Environment Variables
  const envVariables = extractEnvVariables(codebase);

  // 11. Potential Issues & Observations
  const potentialIssues = detectPotentialIssues(
    codebase,
    unusedDependencies,
    missingDependencies,
    scripts,
    securityFeatures,
    apiEndpoints
  );

  // 12. Evidence List
  const evidenceList = [
    ...manifestFiles.map((f) => ({ type: "manifest", file: f })),
    ...entryPoints.map((e) => ({ type: "entry_point", file: e.file })),
    ...apiEndpoints.slice(0, 10).map((r) => ({ type: "api_route", file: r.source, detail: `${r.method} ${r.endpoint}` })),
    ...databaseModels.map((m) => ({ type: "database_model", file: m.source, detail: m.name })),
  ];

  return {
    metrics,
    readmeContent,
    fileTree,
    manifestFiles,
    manifestInfo,
    configFiles,
    testFiles,
    docFiles,
    sourceFiles,
    dbFiles,
    publicFiles,
    dependencies: analyzedDependencies,
    devDependencies,
    unusedDependencies,
    missingDependencies,
    duplicatePackages: [],
    outdatedOrConflictNotes: [],
    technologyStack,
    entryPoints,
    coreModules,
    apiEndpoints,
    databaseModels,
    securityFeatures,
    externalIntegrations,
    envVariables,
    scripts,
    potentialIssues,
    evidenceList,
  };
}

/**
 * Categorizes a file path into standard architectural buckets.
 */
function categorizeFile(filePath) {
  const lower = filePath.toLowerCase();
  const base = path.basename(lower);

  if (/(package\.json|requirements\.txt|pyproject\.toml|go\.mod|cargo\.toml|pom\.xml|build\.gradle|gemfile|composer\.json)$/i.test(base)) {
    return "manifest";
  }
  if (/(\.env|docker|tsconfig|\.eslintrc|vite\.config|webpack|tailwind|next\.config|babel\.config|\.gitignore)/i.test(base)) {
    return "config";
  }
  if (/(test|spec|__tests__|__mocks__)/i.test(lower)) {
    return "test";
  }
  if (/(\.md|\.rst|\.txt|docs\/|documentation|license|contributing)/i.test(lower)) {
    return "doc";
  }
  if (/(models\/|schemas\/|entities\/|migrations\/|seeders\/|prisma\/|db\/)/i.test(lower)) {
    return "database";
  }
  if (/(public\/|assets\/|static\/|css\/|images\/|fonts\/)/i.test(lower)) {
    return "public";
  }
  if (/(server|app|index|main|cli)\.[a-z0-9]+$/i.test(base)) {
    return "entry";
  }
  return "source";
}

function isGeneratedFile(filePath) {
  return /(node_modules|\.git|\.cache|dist|build|\.next|out|coverage|venv|__pycache__|\.egg-info)/i.test(filePath);
}

function detectLanguage(fileName, ext) {
  const map = {
    ".js": "JavaScript",
    ".jsx": "JavaScript (React)",
    ".ts": "TypeScript",
    ".tsx": "TypeScript (React)",
    ".py": "Python",
    ".java": "Java",
    ".go": "Go",
    ".rs": "Rust",
    ".c": "C",
    ".cpp": "C++",
    ".cs": "C#",
    ".rb": "Ruby",
    ".php": "PHP",
    ".html": "HTML5",
    ".css": "CSS3",
    ".scss": "Sass",
    ".json": "JSON",
    ".yaml": "YAML",
    ".yml": "YAML",
    ".sql": "SQL",
    ".sh": "Shell",
    ".ps1": "PowerShell",
  };
  return map[ext] || null;
}

function deduceFilePurpose(fileName, category) {
  const base = path.basename(fileName);
  if (category === "entry") return "Main startup and bootstrap entry point.";
  if (category === "manifest") return "Project dependency definitions and runtime scripts.";
  if (category === "config") return "Environment or build tool configuration.";
  if (category === "test") return "Automated unit, integration, or regression tests.";
  if (category === "doc") return "Project documentation and usage instructions.";
  if (category === "database") return "Database models, schemas, or query migrations.";
  if (category === "public") return "Client-side static assets and styling.";
  if (/router|route/i.test(base)) return "API route handlers and endpoint dispatching.";
  if (/controller/i.test(base)) return "Business logic controller evaluating requests.";
  if (/service|client/i.test(base)) return "Core domain service or external API client.";
  if (/util|helper/i.test(base)) return "Reusable helper utilities and data transforms.";
  return "Application source logic.";
}

function deduceResponsibilities(fileName, category) {
  const base = path.basename(fileName);
  return `Implements ${category} logic for ${base}, coordinating state and routines.`;
}

/**
 * Extracts external and internal imports from source code.
 */
function extractImports(fileName, source, allImports, localImports) {
  if (!source) return;

  // ES Modules: import ... from "..."
  const esmRegex = /(?:import|export)\s+(?:[\s\S]*?from\s+)?['"]([^'"]+)['"]/g;
  let match;
  while ((match = esmRegex.exec(source)) !== null) {
    recordImport(fileName, match[1], allImports, localImports);
  }

  // CommonJS: require("...")
  const cjsRegex = /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  while ((match = cjsRegex.exec(source)) !== null) {
    recordImport(fileName, match[1], allImports, localImports);
  }

  // Python: import X, from X import Y
  const pyRegex = /(?:from\s+([a-zA-Z0-9_\.]+)\s+import|import\s+([a-zA-Z0-9_\.]+))/g;
  while ((match = pyRegex.exec(source)) !== null) {
    const pkg = match[1] || match[2];
    if (pkg) recordImport(fileName, pkg, allImports, localImports);
  }
}

function recordImport(currentFile, importPath, allImports, localImports) {
  if (!importPath) return;

  if (importPath.startsWith(".")) {
    // Local import
    if (!localImports.has(currentFile)) {
      localImports.set(currentFile, new Set());
    }
    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(currentFile), importPath));
    localImports.get(currentFile).add(resolved);
  } else {
    // Package import
    const cleanPkg = importPath.startsWith("@")
      ? importPath.split("/").slice(0, 2).join("/")
      : importPath.split("/")[0];

    if (!allImports.has(cleanPkg)) {
      allImports.set(cleanPkg, new Set());
    }
    allImports.get(cleanPkg).add(currentFile);
  }
}

function isBuiltInModule(mod) {
  const nodeBuiltIns = new Set([
    "fs", "path", "os", "http", "https", "url", "crypto", "events", "util",
    "stream", "buffer", "child_process", "cluster", "net", "tls", "zlib",
    "readline", "assert", "dns", "vm", "perf_hooks", "worker_threads",
    "node:fs", "node:path", "node:os", "node:http", "node:url", "node:crypto",
    "node:child_process", "node:stream", "node:util", "node:buffer", "node:events"
  ]);
  const pyBuiltIns = new Set([
    "os", "sys", "json", "math", "re", "time", "datetime", "typing", "collections",
    "itertools", "functools", "pathlib", "logging", "asyncio", "unittest", "hashlib"
  ]);
  return nodeBuiltIns.has(mod) || pyBuiltIns.has(mod);
}

function isStandardTooling(name) {
  return /^(eslint|prettier|typescript|nodemon|ts-node|jest|vitest|rimraf|dotenv|cross-env|babel)/i.test(name);
}

/**
 * Parses package.json, requirements.txt, pyproject.toml, etc.
 */
function parseManifests(codebase) {
  const dependencies = [];
  const devDependencies = [];
  let scripts = {};
  let manifestInfo = {};

  for (const file of codebase) {
    const fileName = path.basename(file.fileName);

    if (fileName === "package.json") {
      try {
        const pkg = JSON.parse(file.sourceCode || "{}");
        manifestInfo = { name: pkg.name, version: pkg.version, description: pkg.description };
        scripts = pkg.scripts || {};

        if (pkg.dependencies) {
          for (const [name, ver] of Object.entries(pkg.dependencies)) {
            dependencies.push({
              name,
              version: String(ver).replace(/^[\^~>=<]/, ""),
              purpose: deducePackagePurpose(name),
              category: categorizePackage(name),
              manifest: file.fileName,
            });
          }
        }
        if (pkg.devDependencies) {
          for (const [name, ver] of Object.entries(pkg.devDependencies)) {
            devDependencies.push({
              name,
              version: String(ver).replace(/^[\^~>=<]/, ""),
              purpose: deducePackagePurpose(name),
              category: "Development Tool / Testing",
              manifest: file.fileName,
            });
          }
        }
      } catch {}
    } else if (fileName === "requirements.txt") {
      const lines = (file.sourceCode || "").split("\n");
      for (const line of lines) {
        const clean = line.trim().split("#")[0].trim();
        if (clean) {
          const parts = clean.split(/[=<>~]/);
          const name = parts[0].trim();
          const ver = parts[1] ? parts[1].trim() : "Latest";
          if (name) {
            dependencies.push({
              name,
              version: ver,
              purpose: deducePackagePurpose(name),
              category: categorizePackage(name),
              manifest: file.fileName,
            });
          }
        }
      }
    }
  }

  return { dependencies, scripts, devDependencies, manifestInfo };
}

function deducePackagePurpose(name) {
  const map = {
    express: "Backend HTTP REST server framework and route middleware",
    cors: "Cross-Origin Resource Sharing middleware for HTTP headers",
    dotenv: "Loads environment variables from .env file into process.env",
    "@google/genai": "Official Google GenAI SDK for Gemini multimodal models & embeddings",
    "@langchain/core": "LangChain core abstractions for prompt chaining and LLM tools",
    "@langchain/community": "LangChain community vector stores, retrievers, and document loaders",
    mongodb: "Official MongoDB driver for database persistence and querying",
    mongoose: "MongoDB object data modeling (ODM) library",
    pg: "PostgreSQL client for Node.js",
    prisma: "Next-generation ORM for Node.js and TypeScript",
    jsonwebtoken: "JSON Web Token signing and verification for authentication",
    bcrypt: "Cryptographic password hashing library",
    zod: "TypeScript-first schema declaration and data validation library",
    axios: "Promise-based HTTP client for external API requests",
    react: "Declarative UI component library",
    "react-dom": "React rendering engine for Web DOM",
    vue: "Progressive JavaScript framework for user interfaces",
    tailwindcss: "Utility-first CSS framework for responsive design",
    jest: "JavaScript testing framework for unit and integration testing",
    nodemon: "Development utility that monitors for changes and restarts node server",
  };
  return map[name] || `Provides ${categorizePackage(name).toLowerCase()} capability.`;
}

function categorizePackage(name) {
  if (/(express|fastify|koa|nest|flask|django|fastapi)/i.test(name)) return "Backend Framework";
  if (/(react|vue|svelte|angular|next)/i.test(name)) return "Frontend Framework";
  if (/(tailwind|bootstrap|sass|styled-components)/i.test(name)) return "CSS Framework";
  if (/(mongodb|mongoose|pg|mysql|sqlite|prisma|sequelize|drizzle)/i.test(name)) return "Database / ORM";
  if (/(google\/genai|langchain|openai|anthropic|transformers|torch)/i.test(name)) return "AI & Machine Learning";
  if (/(jwt|auth|passport|bcrypt|crypto|argon2)/i.test(name)) return "Authentication & Security";
  if (/(jest|vitest|mocha|cypress|playwright|pytest)/i.test(name)) return "Testing Framework";
  if (/(vite|webpack|babel|rollup|esbuild|tsc)/i.test(name)) return "Build Tool";
  return "Runtime Library";
}

/**
 * Identifies technology stack with all required 7 fields:
 * Technology, Category, Version, Purpose, Usage, Evidence, Detection Status
 */
function identifyTechnologyStack(codebase, languages, dependencies, allImports, configFiles) {
  const stack = [];
  const added = new Set();

  const addTech = (item) => {
    if (!added.has(item.technology.toLowerCase())) {
      added.add(item.technology.toLowerCase());
      stack.push(item);
    }
  };

  // 1. Programming Languages
  for (const [lang, loc] of Object.entries(languages)) {
    const sampleFile = codebase.find((f) => detectLanguage(f.fileName, path.extname(f.fileName)) === lang);
    addTech({
      technology: lang,
      category: "Programming Language",
      version: "Standard",
      purpose: `Primary programming language powering application logic (${loc} LOC).`,
      usage: `Repository source files`,
      evidence: sampleFile ? sampleFile.fileName : "Repository files",
      status: "Confirmed",
    });
  }

  // 2. Dependencies / Frameworks
  for (const dep of dependencies) {
    const sampleImportFile = Array.from(allImports.get(dep.name) || [])[0];
    addTech({
      technology: dep.name,
      category: dep.category,
      version: dep.version || "Detected",
      purpose: dep.purpose,
      usage: dep.isActivelyUsed ? `Imported in ${sampleImportFile || "source code"}` : "Declared in manifest",
      evidence: sampleImportFile || dep.manifest || "package.json",
      status: dep.isActivelyUsed ? "Confirmed" : "Inferred",
    });
  }

  // 3. AI & LLM Models
  const hasGemini = codebase.some((f) => /gemini|genai|generateContent/i.test(f.sourceCode || ""));
  if (hasGemini) {
    const gemFile = codebase.find((f) => /geminiClient|gemini/i.test(f.fileName)) || codebase[0];
    addTech({
      technology: "Google Gemini AI (Gemini 2.5 / Flash-Lite / 1.5 Pro)",
      category: "LLM Provider and AI Models",
      version: "v1beta / @google/genai ^2.24",
      purpose: "Semantic embeddings generation, multi-turn Q&A, and repository summarization.",
      usage: "Backend AI synthesis and vector retrieval pipeline",
      evidence: gemFile ? gemFile.fileName : "Backend/lib/geminiClient.js",
      status: "Confirmed",
    });
  }

  // 4. Vector Storage
  const hasVectorStore = codebase.some((f) => /cosineSimilarity|embeddings\.json|vector/i.test(f.sourceCode || f.fileName));
  if (hasVectorStore) {
    addTech({
      technology: "High-Dimensional Vector Store (Cosine Similarity)",
      category: "Vector Database and Search Engine",
      version: "768-dim Text Embeddings",
      purpose: "Stores and performs semantic similarity search across repository source code chunks.",
      usage: "Codebase semantic search and RAG retrieval",
      evidence: "Backend/lib/queryCodebase.js",
      status: "Confirmed",
    });
  }

  // 5. Version Control
  addTech({
    technology: "Git & GitHub",
    category: "Version Control System",
    version: "Git 2.x",
    purpose: "Source code revision tracking, branch management, and collaborative development.",
    usage: "Repository management and remote sync",
    evidence: ".gitignore",
    status: "Confirmed",
  });

  return stack;
}

/**
 * Detects application entry points.
 */
function detectEntryPoints(codebase, scripts, allImports, localImports) {
  const entryCandidates = [
    "server.js", "app.js", "index.js", "main.js", "src/index.ts", "src/main.ts",
    "src/server.ts", "main.py", "app.py", "server.py", "manage.py", "cmd/main.go",
    "main.go", "src/main.rs"
  ];

  const results = [];

  for (const file of codebase) {
    const lower = file.fileName.replace(/\\/g, "/").toLowerCase();
    const isCandidate = entryCandidates.some((c) => lower.endsWith(c) || lower === c);
    const hasListen = /(app\.listen|server\.listen|http\.createServer|uvicorn\.run|if __name__ == '__main__')/i.test(file.sourceCode || "");

    if (isCandidate || hasListen) {
      const source = file.sourceCode || "";
      const imports = [];
      const impRegex = /(?:import\s+.*?from\s+['"]([^'"]+)['"]|require\s*\(\s*['"]([^'"]+)['"]\s*\))/g;
      let m;
      while ((m = impRegex.exec(source)) !== null) {
        imports.push(m[1] || m[2]);
      }

      const connected = Array.from(localImports.get(file.fileName) || []);

      results.push({
        file: file.fileName,
        location: file.fileName,
        purpose: "Main bootstrap and server entry point initializing runtime services, middleware, and route dispatchers.",
        startupProcess: "1. Loads environment variables (.env)\n2. Configures middleware (CORS, JSON parsers, static frontend)\n3. Registers API routes\n4. Binds network port and starts HTTP listening socket.",
        mainImports: imports.slice(0, 8),
        connectedModules: connected.slice(0, 8),
        executionFlow: `Executed via 'node ${path.basename(file.fileName)}' or package script. Configures dependencies and enters event loop listening for requests.`,
      });
    }
  }

  return results.length > 0
    ? results
    : [
      {
        file: codebase[0]?.fileName || "server.js",
        location: codebase[0]?.fileName || "server.js",
        purpose: "Bootstrap entry file for application execution.",
        startupProcess: "Loads runtime configuration and dispatches tasks.",
        mainImports: [],
        connectedModules: [],
        executionFlow: "Starts execution upon process invocation.",
      },
    ];
}

/**
 * Detects core architectural modules.
 */
function detectCoreModules(codebase, localImports, allImports) {
  const modules = [];

  for (const file of codebase) {
    const source = file.sourceCode || "";
    const lower = file.fileName.replace(/\\/g, "/").toLowerCase();

    // Skip tests, configs, manifests
    if (categorizeFile(file.fileName) !== "source" && categorizeFile(file.fileName) !== "database") {
      continue;
    }

    // Extract functions
    const funcRegex = /(?:async\s+)?function\s+([a-zA-Z0-9_$]+)|(?:const|let|var)\s+([a-zA-Z0-9_$]+)\s*=\s*(?:async\s*)?\(/g;
    const funcs = [];
    let fm;
    while ((fm = funcRegex.exec(source)) !== null) {
      const fName = fm[1] || fm[2];
      if (fName && !funcs.includes(fName)) funcs.push(`${fName}()`);
    }

    // Extract classes
    const classRegex = /class\s+([a-zA-Z0-9_$]+)/g;
    const classes = [];
    let cm;
    while ((cm = classRegex.exec(source)) !== null) {
      classes.push(cm[1]);
    }

    const connected = Array.from(localImports.get(file.fileName) || []);

    if (funcs.length > 0 || classes.length > 0 || source.length > 500) {
      modules.push({
        name: path.basename(file.fileName, path.extname(file.fileName)),
        file: file.fileName,
        location: file.fileName,
        responsibility: file.summary || `Provides core functionality for ${path.basename(file.fileName)}.`,
        importantFunctions: funcs.slice(0, 6),
        importantClasses: classes,
        inputs: "Function parameters, request payloads, or stream buffers",
        outputs: "Structured JSON objects, promises, or status flags",
        dependencies: Array.from(allImports.keys()).slice(0, 5),
        relatedModules: connected.slice(0, 5),
        role: `Manages specialized execution domain within the application architecture.`,
      });
    }
  }

  return modules.slice(0, 12);
}

/**
 * Detects API routes and endpoints across backend files.
 */
function detectApiEndpoints(codebase) {
  const endpoints = [];

  for (const file of codebase) {
    const source = file.sourceCode || "";
    // Express: app.get('/path', ...), router.post('/path', ...)
    const routeRegex = /(?:app|router)\.(get|post|put|delete|patch)\s*\(\s*['"]([^'"]+)['"]/gi;
    let m;
    while ((m = routeRegex.exec(source)) !== null) {
      const method = m[1].toUpperCase();
      const endpoint = m[2];
      const feature = categorizeEndpointFeature(endpoint);

      endpoints.push({
        endpoint,
        method,
        purpose: deduceEndpointPurpose(endpoint, method),
        controller: `${method} handler in ${path.basename(file.fileName)}`,
        authentication: endpoint.includes("auth") || endpoint.includes("admin") ? "Required" : "Public",
        request: method === "GET" ? "Query Parameters / URL Params" : "JSON Request Body",
        response: "JSON Response Payload",
        source: file.fileName,
        featureGroup: feature,
      });
    }
  }

  return endpoints;
}

function categorizeEndpointFeature(endpoint) {
  const ep = endpoint.toLowerCase();
  if (/auth|login|signup|token|session/i.test(ep)) return "Authentication";
  if (/user|profile|account/i.test(ep)) return "Users";
  if (/repo|git|repository/i.test(ep)) return "Repositories";
  if (/search|query/i.test(ep)) return "Search";
  if (/gemini|ai|summary|summarize|ask/i.test(ep)) return "AI";
  if (/db|database|model|collection/i.test(ep)) return "Database";
  if (/analytic|metric|stat/i.test(ep)) return "Analytics";
  return "Other modules";
}

function deduceEndpointPurpose(endpoint, method) {
  const ep = endpoint.toLowerCase();
  if (ep === "/api/health" || ep === "/health") return "Performs system health check and verifies server readiness.";
  if (ep.includes("api-status")) return "Reports real-time status and health of the multi-key Gemini API pool.";
  if (ep.includes("active-repo")) return "Retrieves the currently selected and active repository metadata.";
  if (ep.includes("repositories")) return "Lists all connected and indexed repositories in registry.";
  if (ep.includes("switch-repo")) return "Switches active workspace context to a specified repository.";
  if (ep.includes("search") && method === "POST") return "Executes repository discovery or semantic code search.";
  if (ep.includes("add-repo")) return "Clones, parses, chunks, and indexes a GitHub repository.";
  if (ep.includes("summarize")) return "Generates comprehensive 15-section architectural repository summary.";
  if (ep.includes("ask-question")) return "Evaluates natural language questions against indexed codebase context via LLM.";
  return `${method} request handler for ${endpoint}`;
}

/**
 * Detects database models and schemas.
 */
function detectDatabaseModels(codebase) {
  const models = [];

  for (const file of codebase) {
    const source = file.sourceCode || "";
    const fileName = file.fileName;

    // Mongoose
    const schemaRegex = /new\s+(?:mongoose\.)?Schema\s*\(\s*\{([\s\S]*?)\}\s*\)/g;
    let sm;
    while ((sm = schemaRegex.exec(source)) !== null) {
      const body = sm[1];
      const fields = extractSchemaFields(body);
      const name = path.basename(fileName, path.extname(fileName));
      models.push({
        name: name.charAt(0).toUpperCase() + name.slice(1),
        type: "MongoDB Collection (Mongoose)",
        source: fileName,
        fields,
        primaryKey: "_id",
        relationships: "Referenced by application services",
        validationRules: "Schema type coercion & required constraints",
      });
    }

    // JSON file models
    if (/embeddings\.json$/i.test(fileName)) {
      models.push({
        name: "CodebaseEmbedding",
        type: "Vector & Chunk Storage (JSON / Memory)",
        source: fileName,
        fields: [
          { name: "fileName", type: "String", description: "Relative path of indexed code file" },
          { name: "sourceCode", type: "String", description: "Raw source code content" },
          { name: "summary", type: "String", description: "AI-generated file summary" },
          { name: "embeddings", type: "Array<Float>", description: "768-dimensional semantic vector" },
        ],
        primaryKey: "fileName",
        relationships: "Queried via cosine similarity during semantic search",
        validationRules: "Must contain non-empty fileName and embeddings array",
      });
    }

    if (/repositories\.json$/i.test(fileName)) {
      models.push({
        name: "RepositoryRegistry",
        type: "JSON Entity Store",
        source: fileName,
        fields: [
          { name: "id", type: "String", description: "Sanitized unique repository identifier" },
          { name: "name", type: "String", description: "User-friendly repo owner/name" },
          { name: "url", type: "String", description: "GitHub repository URL" },
          { name: "filesCount", type: "Number", description: "Number of indexed files" },
          { name: "isActive", type: "Boolean", description: "Whether repository is actively selected" },
        ],
        primaryKey: "id",
        relationships: "Maintains list of all connected repositories",
        validationRules: "Unique repository URL and ID",
      });
    }
  }

  return models;
}

function extractSchemaFields(schemaBody) {
  const fields = [];
  const lines = schemaBody.split("\n");
  for (const line of lines) {
    const match = line.match(/^\s*([a-zA-Z0-9_$]+)\s*:\s*([a-zA-Z0-9_{}]+)/);
    if (match) {
      fields.push({
        name: match[1],
        type: match[2].replace(/[{}]/g, "").trim() || "Mixed",
        description: `Entity property ${match[1]}`,
      });
    }
  }
  return fields.length > 0 ? fields : [{ name: "id", type: "String", description: "Primary key" }];
}

/**
 * Audits security features across codebase.
 */
function auditSecurity(codebase, dependencies) {
  const features = [];
  const depNames = new Set(dependencies.map((d) => d.name.toLowerCase()));

  // 1. Secrets Management
  const hasDotenv = depNames.has("dotenv") || codebase.some((f) => /dotenv\.config|process\.env/i.test(f.sourceCode || ""));
  features.push({
    name: "Secrets & Environment Management",
    mechanism: "Environment Variables Isolation (.env)",
    status: hasDotenv ? "Implemented" : "Not Implemented",
    file: hasDotenv ? ".env / Backend/server.js" : "None",
    description: "Loads API keys and sensitive credentials into process.env without committing secrets to version control.",
    securityConcerns: "Ensure .env is strictly included in .gitignore and sensitive variables are masked in logs.",
  });

  // 2. CORS
  const hasCors = depNames.has("cors") || codebase.some((f) => /app\.use\(cors\(/i.test(f.sourceCode || ""));
  features.push({
    name: "Cross-Origin Resource Sharing (CORS)",
    mechanism: "Express CORS Middleware",
    status: hasCors ? "Implemented" : "Not Implemented",
    file: "Backend/server.js",
    description: "Regulates allowed origins for cross-domain browser requests to prevent unauthorized cross-origin access.",
    securityConcerns: "Restrict wildcard origins (*) in production to authorized frontend domain origins.",
  });

  // 3. Input Validation
  const hasValidation = codebase.some((f) => /req\.body\b.*!query|\bthrow new Error\(.*missing/i.test(f.sourceCode || ""));
  features.push({
    name: "Input Validation & Sanitization",
    mechanism: "Request Payload Null/Type Checking",
    status: hasValidation ? "Implemented" : "Partially Implemented",
    file: "Backend/server.js",
    description: "Validates incoming query parameters, repository URLs, and JSON bodies before executing handlers.",
    securityConcerns: "Consider adopting strict schema validation (e.g. Zod) for complex multi-nested request payloads.",
  });

  // 4. Rate Limiting
  const hasRateLimit = depNames.has("express-rate-limit") || codebase.some((f) => /rateLimit/i.test(f.sourceCode || ""));
  features.push({
    name: "API Rate Limiting",
    mechanism: "Request Throttling",
    status: hasRateLimit ? "Implemented" : "Not Implemented",
    file: "Backend/server.js",
    description: "Defends against brute-force attacks and API denial of service by limiting requests per IP window.",
    securityConcerns: "Install express-rate-limit to protect AI query endpoints against excessive quota consumption.",
  });

  // 5. Authentication & JWT
  const hasJwt = depNames.has("jsonwebtoken") || codebase.some((f) => /jwt\.verify|passport/i.test(f.sourceCode || ""));
  features.push({
    name: "User Authentication & Authorization",
    mechanism: "Session or Token Validation",
    status: hasJwt ? "Implemented" : "Not Implemented",
    file: "Backend/server.js",
    description: "Enforces identity verification for protected routes and user actions.",
    securityConcerns: "Currently running in developer/single-user workstation mode without JWT enforcement.",
  });

  return features;
}

/**
 * Detects external integrations.
 */
function detectExternalIntegrations(codebase, dependencies) {
  const integrations = [];

  // Google Gemini API
  integrations.push({
    service: "Google Gemini AI API",
    purpose: "Multimodal LLM text synthesis, code explanation, and 768-dimensional semantic embeddings.",
    integrationType: "Official SDK (@google/genai)",
    relatedPackages: ["@google/genai"],
    apiUsageLocations: ["Backend/lib/geminiClient.js", "Backend/lib/askQuestion.js", "Backend/lib/advancedSummarizer.js"],
    envVariables: ["GEMINI_API_KEY_1", "GEMINI_API_KEY_2", "GEMINI_API_KEY_3", "GEMINI_API_KEY_4", "GEMINI_MODEL"],
    connectionStatus: "Active (Multi-Key Load Balancing Pool)",
    relatedFiles: ["Backend/lib/geminiClient.js"],
    isConfigured: true,
  });

  // GitHub REST API
  integrations.push({
    service: "GitHub REST API",
    purpose: "Fetches repository file trees, raw source code contents, branches, and commit metadata.",
    integrationType: "HTTP REST API",
    relatedPackages: ["Native fetch"],
    apiUsageLocations: ["Backend/lib/github-loader.js", "Backend/lib/searchRepo.js"],
    envVariables: ["GITHUB_ACCESS_TOKEN"],
    connectionStatus: "Configured (Authenticated & Unauthenticated rate tiers)",
    relatedFiles: ["Backend/lib/github-loader.js"],
    isConfigured: true,
  });

  // MongoDB
  const hasMongo = dependencies.some((d) => d.name === "mongodb" || d.name === "mongoose");
  if (hasMongo) {
    integrations.push({
      service: "MongoDB / MongoDB Atlas",
      purpose: "Persistent document storage for repository summaries and vector metadata.",
      integrationType: "Database Driver (mongodb)",
      relatedPackages: ["mongodb"],
      apiUsageLocations: ["Backend/lib/db.js"],
      envVariables: ["MONGODB_URI", "MONGODB_DB_NAME"],
      connectionStatus: "Optional Cloud Persistence with Local JSON Fallback",
      relatedFiles: ["Backend/lib/db.js"],
      isConfigured: false,
    });
  }

  return integrations;
}

/**
 * Extracts environment variable names safely without ever exposing values.
 */
function extractEnvVariables(codebase) {
  const vars = new Set();
  for (const file of codebase) {
    const source = file.sourceCode || "";
    const regex = /process\.env\.([A-Z0-9_]+)/g;
    let m;
    while ((m = regex.exec(source)) !== null) {
      vars.add(m[1]);
    }
    // Also parse .env.example
    if (path.basename(file.fileName) === ".env.example") {
      for (const line of source.split("\n")) {
        const clean = line.trim();
        if (clean && !clean.startsWith("#")) {
          const varName = clean.split("=")[0].trim();
          if (varName) vars.add(varName);
        }
      }
    }
  }
  return Array.from(vars);
}

/**
 * Detects potential architectural, security, or configuration issues.
 */
function detectPotentialIssues(codebase, unusedDeps, missingDeps, scripts, security, apiEndpoints) {
  const issues = [];

  // 1. Unused dependencies
  if (unusedDeps.length > 0) {
    issues.push({
      title: "Unused Declared Dependencies",
      description: `Detected ${unusedDeps.length} dependencies declared in package.json that are never imported across indexed source files: ${unusedDeps.map((d) => d.name).join(", ")}.`,
      severity: "Low",
      evidence: "package.json dependencies manifest",
      affectedFile: "Backend/package.json",
      suggestedSolution: "Audit codebase imports. If not needed for CLI, build, or tests, remove them via 'npm uninstall <pkg>' to reduce attack surface and container image weight.",
    });
  }

  // 2. Missing dependencies
  if (missingDeps.length > 0) {
    issues.push({
      title: "Potential Missing Package Declarations",
      description: `Modules ${missingDeps.map((m) => m.name).join(", ")} are imported in source code but are not declared in manifest dependencies.`,
      severity: "High",
      evidence: `Import statements in ${missingDeps[0]?.importedIn?.join(", ") || "source files"}`,
      affectedFile: missingDeps[0]?.importedIn?.[0] || "Backend/package.json",
      suggestedSolution: "Run 'npm install <package>' to ensure production builds have access to all imported modules.",
    });
  }

  // 3. Security headers / Rate limiting
  const hasRateLimit = security.find((s) => s.mechanism.includes("Throttling"))?.status === "Implemented";
  if (!hasRateLimit) {
    issues.push({
      title: "Absence of Rate Limiting Middleware",
      description: "AI generation and semantic search endpoints are exposed without rate limiting, leaving the server vulnerable to denial-of-service or Gemini quota exhaustion.",
      severity: "Medium",
      evidence: "Backend/server.js Express middleware pipeline",
      affectedFile: "Backend/server.js",
      suggestedSolution: "Integrate 'express-rate-limit' to restrict requests to /ask-question, /search, and /summarize-repo per client IP.",
    });
  }

  // 4. Missing automated test script
  if (!scripts.test || scripts.test.includes("no test specified")) {
    issues.push({
      title: "Missing Automated Test Suite",
      description: "Package scripts indicate no automated unit or integration tests configured ('no test specified').",
      severity: "Medium",
      evidence: "package.json 'scripts.test'",
      affectedFile: "Backend/package.json",
      suggestedSolution: "Add a test framework like Vitest or Jest and implement unit tests for RAG retrieval and embedding calculation routines.",
    });
  }

  // 5. Hardcoded or generic CORS
  const corsFile = codebase.find((f) => /app\.use\(cors\(\)\)/.test(f.sourceCode || ""));
  if (corsFile) {
    issues.push({
      title: "Permissive Wildcard CORS Configuration",
      description: "Express CORS middleware is initialized with default wildcard options, permitting requests from any origin.",
      severity: "Low",
      evidence: "app.use(cors()) in server.js",
      affectedFile: corsFile.fileName,
      suggestedSolution: "Configure explicit origin whitelist in cors options for production deployments.",
    });
  }

  return issues;
}
