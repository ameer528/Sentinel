import { db } from "./db";

// No login yet, so the "current" workspace is the first one in the database.
// Real sign-in and per-user workspaces come in a later batch.
export async function getCurrentOrg() {
  return db.organisation.findFirst({ orderBy: { createdAt: "asc" } });
}
