/**
 * Data-access entry point. The UI imports `getRepository()` from here and never
 * reaches for `localStorage`/`fetch` itself. This is the single seam where the
 * backend attaches later: swap `createLocalAdapter` for `createRestAdapter` and
 * nothing else changes (docs/02-architecture.md, docs/10-port-plan.md Phase 7).
 */

import { createLocalAdapter } from "./localAdapter";
import { createRestAdapter } from "./restAdapter";
import type { SmashersRepository } from "./types";

let instance: SmashersRepository | null = null;

/**
 * Which backend the browser talks to, fixed at build time:
 * `NEXT_PUBLIC_DATA_BACKEND=sheets` → the API (Google Sheets, docs/13-sheets-schema.md);
 * anything else → the in-browser `localAdapter` (demo data, zero setup).
 */
export const DATA_BACKEND: "sheets" | "local" =
  process.env.NEXT_PUBLIC_DATA_BACKEND === "sheets" ? "sheets" : "local";

/** The active repository (lazily-created singleton). */
export function getRepository(): SmashersRepository {
  if (!instance) instance = DATA_BACKEND === "sheets" ? createRestAdapter() : createLocalAdapter();
  return instance;
}

/** Override the active repository (tests / future adapter swap). */
export function setRepository(repo: SmashersRepository): void {
  instance = repo;
}

export * from "./types";
export { createLocalAdapter } from "./localAdapter";
export { createRestAdapter, ApiError } from "./restAdapter";
export { createMemoryStorage } from "./memoryStorage";
export { buildSeed, buildSeedBookings, SEED_USER } from "./seed";
