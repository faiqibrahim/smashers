/**
 * Small private storage for things that don't belong in the sheet: payment
 * screenshots (binary) and short-lived JSON state (login codes, rate limits,
 * the dev WhatsApp outbox). Netlify Blobs in production; a gitignored `.data/`
 * folder locally; in-memory for tests.
 */

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export interface KV {
  getJSON<T>(key: string): Promise<T | null>;
  setJSON(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  putFile(key: string, data: Uint8Array, contentType: string): Promise<void>;
  getFile(key: string): Promise<{ data: Uint8Array; contentType: string } | null>;
}

/** Keys are path-like (`otp/0300…`, `screenshots/b123`); keep them filesystem-safe. */
const safe = (key: string) => key.replace(/[^\w/.-]/g, "_");

export function createMemoryKV(): KV {
  const json = new Map<string, unknown>();
  const files = new Map<string, { data: Uint8Array; contentType: string }>();
  return {
    async getJSON<T>(key: string) {
      return (json.has(key) ? structuredClone(json.get(key)) : null) as T | null;
    },
    async setJSON(key, value) {
      json.set(key, structuredClone(value));
    },
    async delete(key) {
      json.delete(key);
      files.delete(key);
    },
    async putFile(key, data, contentType) {
      files.set(key, { data, contentType });
    },
    async getFile(key) {
      return files.get(key) ?? null;
    },
  };
}

function createFsKV(root: string): KV {
  const p = (key: string) => path.join(root, safe(key));
  return {
    async getJSON<T>(key: string) {
      try {
        return JSON.parse(await readFile(`${p(key)}.json`, "utf8")) as T;
      } catch {
        return null;
      }
    },
    async setJSON(key, value) {
      await mkdir(path.dirname(p(key)), { recursive: true });
      await writeFile(`${p(key)}.json`, JSON.stringify(value));
    },
    async delete(key) {
      await rm(`${p(key)}.json`, { force: true });
      await rm(p(key), { force: true });
      await rm(`${p(key)}.type`, { force: true });
    },
    async putFile(key, data, contentType) {
      await mkdir(path.dirname(p(key)), { recursive: true });
      await writeFile(p(key), data);
      await writeFile(`${p(key)}.type`, contentType);
    },
    async getFile(key) {
      try {
        const [data, contentType] = await Promise.all([readFile(p(key)), readFile(`${p(key)}.type`, "utf8")]);
        return { data: new Uint8Array(data), contentType };
      } catch {
        return null;
      }
    },
  };
}

async function createNetlifyKV(): Promise<KV> {
  const { getStore } = await import("@netlify/blobs");
  // One store per sheet, so staging (dev sheet) and production never share
  // login codes, rate limits or screenshots (Netlify Blobs is site-wide).
  const scope = (process.env.GOOGLE_SHEETS_ID ?? "default").replace(/[^\w-]/g, "").slice(-12);
  const store = getStore({ name: `smashers-${scope}`, consistency: "strong" });
  /**
   * Reading a key that doesn't exist hangs on Netlify's Next.js runtime (seen
   * 2026-12-05: existing keys ~100 ms, missing ones never return). Check
   * existence with `list` first — a different request that answers normally.
   */
  const exists = async (key: string) =>
    (await store.list({ prefix: key })).blobs.some((b) => b.key === key);
  return {
    async getJSON<T>(key: string) {
      if (!(await exists(safe(key)))) return null;
      return ((await store.get(safe(key), { type: "json" })) ?? null) as T | null;
    },
    async setJSON(key, value) {
      await store.setJSON(safe(key), value);
    },
    async delete(key) {
      await store.delete(safe(key));
    },
    async putFile(key, data, contentType) {
      const buf = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
      await store.set(safe(key), buf, { metadata: { contentType } });
    },
    async getFile(key) {
      if (!(await exists(safe(key)))) return null;
      const hit = await store.getWithMetadata(safe(key), { type: "arrayBuffer" });
      if (!hit) return null;
      return {
        data: new Uint8Array(hit.data),
        contentType: String(hit.metadata?.contentType ?? "application/octet-stream"),
      };
    },
  };
}

let kv: Promise<KV> | null = null;

/** Netlify Blobs when running on Netlify, else `.data/` under the project. */
export function getKV(): Promise<KV> {
  if (!kv) {
    const onNetlify = !!(process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT || process.env.SITE_ID);
    kv = onNetlify ? createNetlifyKV() : Promise.resolve(createFsKV(path.join(process.cwd(), ".data")));
  }
  return kv;
}

/** Reject after `ms` so a stuck storage call fails clearly instead of hanging the request. */
function withTimeout<T>(p: Promise<T>, what: string, ms = 8_000): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`storage ${what} timed out after ${ms} ms`)), ms)),
  ]);
}

/** Synchronous handle that resolves the backing store on first use (every call time-limited). */
export function lazyKV(): KV {
  return {
    getJSON: async <T,>(k: string) => withTimeout((await getKV()).getJSON<T>(k), `get ${k}`),
    setJSON: async (k, v) => withTimeout((await getKV()).setJSON(k, v), `set ${k}`),
    delete: async (k) => withTimeout((await getKV()).delete(k), `delete ${k}`),
    putFile: async (k, d, t) => withTimeout((await getKV()).putFile(k, d, t), `put ${k}`, 15_000),
    getFile: async (k) => withTimeout((await getKV()).getFile(k), `get ${k}`),
  };
}
