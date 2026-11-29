import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendEmbeddingsPath = path.resolve(__dirname, "../embeddings.json");
const rootEmbeddingsPath = path.resolve(__dirname, "../../embeddings.json");

export default async function loadCodebaseEmbeddings() {
  console.log("Fetching codebase embeddings...");

  let targetPath = backendEmbeddingsPath;
  try {
    await fs.access(targetPath);
  } catch {
    try {
      await fs.access(rootEmbeddingsPath);
      targetPath = rootEmbeddingsPath;
    } catch {
      console.warn("No embeddings.json file found. Please index a repository first using /add-repo.");
      return [];
    }
  }

  try {
    const data = await fs.readFile(targetPath, "utf-8");
    if (!data.trim()) return [];
    return JSON.parse(data);
  } catch (error) {
    console.error("Error reading codebase embeddings:", error.message);
    return [];
  }
}
