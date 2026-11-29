import cosineSimilarity from "./cosineSimilarity.js";
import embedQuery from "./embedQuery.js";
import loadCodebaseEmbeddings from "./loadCodebaseEmbeddings.js";

export default async function queryCodebase(userQuery) {
  // Step 1: Generate embeddings for userQuery
  const queryEmbedding = await embedQuery(userQuery);

  // Step 2: Load codebase embeddings
  const codebaseEmbeddings = await loadCodebaseEmbeddings();
  if (!Array.isArray(codebaseEmbeddings) || codebaseEmbeddings.length === 0) {
    console.warn("No codebase embeddings available to compare against.");
    return [];
  }

  // Step 3: Compute cosine similarity between query and all file summaries
  const resultArr = codebaseEmbeddings.map((fileObj) => {
    const similarityScore = cosineSimilarity(queryEmbedding, fileObj.embeddings);
    return {
      similarityScore: similarityScore,
      fileName: fileObj.fileName,
      sourceCode: fileObj.sourceCode,
      fileSummary: fileObj.summary,
    };
  });

  // Sort descending by similarity score
  const sorted = resultArr.sort((a, b) => b.similarityScore - a.similarityScore);

  // Filter files with reasonable relevance (threshold: 0.35)
  const matches = sorted.filter((result) => result.similarityScore > 0.35);

  // Return top 5 relevant files, or top 2 files if none beat 0.35 threshold
  if (matches.length > 0) {
    return matches.slice(0, 5);
  }

  return sorted.slice(0, 2);
}
