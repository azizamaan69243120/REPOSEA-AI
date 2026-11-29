import { MongoClient } from "mongodb";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, "../repos_data");
const activeSummaryPath = path.resolve(__dirname, "../repoSummary.json");

let mongoClient = null;
let dbInstance = null;
let isConnected = false;
let connectionAttempted = false;

/**
 * Initializes MongoDB connection if URI is configured in environment.
 * Gracefully falls back to local JSON file storage if not configured or unavailable.
 */
async function getDb() {
  if (isConnected && dbInstance) {
    return dbInstance;
  }
  if (connectionAttempted && !isConnected) {
    return null;
  }

  const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!uri) {
    connectionAttempted = true;
    return null;
  }

  try {
    connectionAttempted = true;
    mongoClient = new MongoClient(uri, {
      serverSelectionTimeoutMS: 3000,
      connectTimeoutMS: 4000,
    });
    await mongoClient.connect();
    const dbName = process.env.MONGODB_DB_NAME || "reposea_ai";
    dbInstance = mongoClient.db(dbName);
    isConnected = true;
    console.log(`[Database] Connected to MongoDB database: "${dbName}"`);
    return dbInstance;
  } catch (err) {
    console.warn(`[Database] MongoDB connection failed (${err.message}). Using local JSON storage fallback.`);
    isConnected = false;
    return null;
  }
}

/**
 * Saves a 15-section repository summary document to storage.
 * Stores in MongoDB when available, and always persists to local repository JSON.
 */
export async function saveSummaryDoc(summaryDoc) {
  if (!summaryDoc || !summaryDoc.repositoryId) {
    throw new Error("Invalid summary document: missing repositoryId");
  }

  const repoId = summaryDoc.repositoryId;

  // 1. Always persist to local repos_data directory
  try {
    await fs.mkdir(dataDir, { recursive: true });
    const localFilePath = path.join(dataDir, `summary_${repoId}.json`);
    await fs.writeFile(localFilePath, JSON.stringify(summaryDoc, null, 2), "utf-8");
  } catch (fileErr) {
    console.warn(`[Database] Warning saving local JSON summary:`, fileErr.message);
  }

  // 2. Also update root repoSummary.json for active repository
  try {
    await fs.writeFile(activeSummaryPath, JSON.stringify(summaryDoc, null, 2), "utf-8");
  } catch {}

  // 3. Persist to MongoDB if available
  try {
    const db = await getDb();
    if (db) {
      const collection = db.collection("repo_summaries");
      await collection.updateOne(
        { repositoryId: repoId },
        {
          $set: {
            ...summaryDoc,
            updatedAt: new Date().toISOString(),
          },
        },
        { upsert: true }
      );
      console.log(`[Database] Successfully upserted 15-section summary to MongoDB for "${repoId}"`);
    }
  } catch (mongoErr) {
    console.warn(`[Database] Could not save to MongoDB (${mongoErr.message}). Local copy preserved.`);
  }

  return summaryDoc;
}

/**
 * Retrieves a repository summary document by repositoryId or URL.
 * Checks MongoDB first if available, then falls back to local JSON.
 */
export async function getSummaryDoc(repoId) {
  if (!repoId) return null;

  // 1. Try MongoDB if connected
  try {
    const db = await getDb();
    if (db) {
      const collection = db.collection("repo_summaries");
      const doc = await collection.findOne({
        $or: [
          { repositoryId: repoId },
          { repository: repoId },
          { "overview.projectName": repoId },
        ],
      });
      if (doc) {
        return doc;
      }
    }
  } catch (mongoErr) {
    console.warn(`[Database] MongoDB query error:`, mongoErr.message);
  }

  // 2. Fall back to local JSON files
  try {
    const localFilePath = path.join(dataDir, `summary_${repoId}.json`);
    const data = await fs.readFile(localFilePath, "utf-8");
    if (data.trim()) {
      return JSON.parse(data);
    }
  } catch {}

  // 3. Fall back to active repoSummary.json
  try {
    const activeData = await fs.readFile(activeSummaryPath, "utf-8");
    if (activeData.trim()) {
      const parsed = JSON.parse(activeData);
      if (parsed.repositoryId === repoId || !parsed.repositoryId) {
        return parsed;
      }
    }
  } catch {}

  return null;
}

/**
 * Lists all summary documents available across local files and MongoDB.
 */
export async function listSummaryDocs() {
  const summaries = [];
  try {
    const files = await fs.readdir(dataDir);
    for (const file of files) {
      if (file.startsWith("summary_") && file.endsWith(".json")) {
        try {
          const raw = await fs.readFile(path.join(dataDir, file), "utf-8");
          summaries.push(JSON.parse(raw));
        } catch {}
      }
    }
  } catch {}
  return summaries;
}

export async function closeDb() {
  if (mongoClient) {
    await mongoClient.close();
    isConnected = false;
    dbInstance = null;
  }
}
