import { embedContentWithRetry } from "./geminiHelper.js";

export default async function embedQuery(userQuery) {
  return await embedContentWithRetry(userQuery);
}
