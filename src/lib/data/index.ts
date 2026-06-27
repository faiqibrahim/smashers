/**
 * Data-access entry point. The UI imports `getRepository()` from here and never
 * reaches for `localStorage`/`fetch` itself. This is the single seam where the
 * backend attaches later: swap `createLocalAdapter` for `createRestAdapter` and
 * nothing else changes (docs/02-architecture.md, docs/10-port-plan.md Phase 7).
 */

import { createLocalAdapter } from "./localAdapter";
import type { SmashersRepository } from "./types";

let instance: SmashersRepository | null = null;

/** The active repository (a lazily-created `localAdapter` singleton for now). */
export function getRepository(): SmashersRepository {
  if (!instance) instance = createLocalAdapter();
  return instance;
}

/** Override the active repository (tests / future adapter swap). */
export function setRepository(repo: SmashersRepository): void {
  instance = repo;
}

export * from "./types";
export { createLocalAdapter } from "./localAdapter";
export { createMemoryStorage } from "./memoryStorage";
export { buildSeed, buildSeedBookings, SEED_USER } from "./seed";
