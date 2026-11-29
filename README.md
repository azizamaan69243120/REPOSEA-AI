# RepoSea AI ⚓🚀

> **AI-Powered Codebase Intelligence, Semantic Code Search & Multi-Repository Exploration**

RepoSea AI connects to public and private GitHub repositories, indexes source code into high-dimensional vector embeddings, and provides an intelligent developer interface for plain-English codebase explanations, semantic search, architectural syntheses, and multi-repository management.

Powered by a **resilient 4-Key Google Gemini API pool** with automatic load-balancing, failover, and branch auto-detection.

---

## 🌟 Key Features

- **⚡ Code Completion & Feature Builder (PPC Architecture)**: Context-aware code completion engine featuring a 3-stage pipeline:
  - **Prompt Proposals**: Scans the active repository to discover candidate code sections, classes, configs, and route handlers.
  - **Prompt Proposal Classifier (PPC)**: Evaluates utility scores (0-100%), filters out noise and boilerplate, and selects essential architectural patterns.
  - **Prompt Composer**: Synthesizes the selected code context, project conventions, and user prompt into an optimized instruction set for Google Gemini, generating production-ready code with complete integration guides.
- **💬 Chat & Answers**: Interactive AI mentor explaining codebase implementation, functions, and architecture in plain, simple English with code block syntax highlighting and referenced files.
- **🔍 Semantic Code Search**: High-dimensional vector similarity search allowing developers to search by natural-language intent rather than exact keyword matches.
- **📑 Architecture & System Overview**: Automated macro-architectural synthesis featuring an interactive application workflow stepper, core module explanations, tech stack badges, and local getting-started steps.
- **📁 Multi-Repository Hub**: Seamlessly connect, index, and switch between multiple local and remote repositories on the fly.
- **⚡ 4-Key Gemini API Pool**: Automated round-robin rotation and quota failover across multiple Google Gemini API keys.
- **🌿 Resilient Git Loading**: Automatic default branch detection (`main`, `master`, `develop`) and shallow git clone fallback for 100% repository ingestion reliability.
- **🎨 Crisp Plain-White UI**: Clean, modern interface designed with modular HTML, CSS, and JS components.

---

## 🛠️ Tech Stack

- **Backend**: Node.js (ES Modules), Express.js, `@google/genai` SDK, `@langchain/community`
- **AI & Vectors**: Google Gemini (`gemini-flash-lite-latest`, `gemini-embedding-001`), Cosine Similarity Search
- **Frontend**: Vanilla ES6+ JavaScript, CSS3 Design System, Marked.js, Highlight.js

---

## 🚀 Getting Started

### 1. Prerequisites
- [Node.js](https://nodejs.org/) (v18 or newer)
- Git installed on your system
- At least one [Google Gemini API Key](https://aistudio.google.com/)

### 2. Clone the Repository
```bash
git clone https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git
cd arepo
```

### 3. Install Dependencies
```bash
cd Backend
npm install
```

### 4. Configure Environment Variables
Copy `.env.example` to `.env` in the `Backend` directory:
```bash
cp .env.example .env
```
Open `Backend/.env` and add your Google Gemini API key(s):
```env
GEMINI_API_KEY_1=your_gemini_api_key_here
GEMINI_API_KEY_2=optional_second_key
GEMINI_API_KEY_3=optional_third_key
GEMINI_API_KEY_4=optional_fourth_key

PORT=8080
```

### 5. Start the Server
```bash
node server.js
```
Open your browser and navigate to:
**`http://localhost:8080`**

---

## 📂 Project Structure

```text
├── Backend/
│   ├── lib/
│   │   ├── askQuestion.js            # Synthesizes answers to developer questions
│   │   ├── codeCompletionPPC.js      # 3-Stage Prompt Proposal Classifier & Code Completion Engine
│   │   ├── cosineSimilarity.js       # Vector similarity calculation
│   │   ├── embedQuery.js             # Generates query embeddings
│   │   ├── embedSummary.js           # Generates document embeddings
│   │   ├── geminiClient.js           # Multi-key rotating API pool & fallbacks
│   │   ├── geminiHelper.js           # Unified generation & embedding helper
│   │   ├── generateDocSummary.js     # AST/Code summary generator
│   │   ├── github-loader.js          # Branch detection & git shallow cloner
│   │   ├── indexRepo.js              # Repository ingestion & embedding pipeline
│   │   ├── loadCodebaseEmbeddings.js # In-memory vector store loader
│   │   ├── queryCodebase.js          # Semantic similarity ranker
│   │   ├── repoManager.js            # Multi-repository state & registry
│   │   ├── searchRepo.js             # GitHub search & candidate identifier
│   │   └── summarizeRepo.js          # Architecture & workflow generator
│   ├── .env.example                  # Environment configuration template
│   ├── package.json
│   └── server.js                     # Express HTTP server & static frontend host
│
├── Frontend/
│   ├── css/
│   │   └── style.css                 # Plain-white clean design system
│   ├── js/
│   │   ├── api.js                    # Shared API base & toast system
│   │   ├── chat.js                   # Chat & Answers controller
│   │   ├── navbar.js                 # Navbar, repo switcher & health monitor
│   │   ├── overview.js               # System overview & workflow stepper controller
│   │   ├── repositories.js           # Repository ingestion & progress bar controller
│   │   └── search.js                 # Unified Code Search & PPC Completion controller
│   ├── index.html                    # Chat & Answers Page
│   ├── search.html                   # Unified Code Search & Completion (PPC) Page
│   ├── overview.html                 # Architecture & System Overview Page
│   └── repositories.html             # Connect & Index Repositories Page
│
├── .gitignore
├── .env.example
└── README.md
```

---

## 🔒 Security
- Live API keys, `.env` files, and local vector data caches are strictly excluded via `.gitignore`.
- Always store sensitive credentials in environment variables and never commit `.env` files.

---

## 📄 License
MIT License. Open source for developers.
