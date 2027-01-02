/**
 * Netlify event function: runs once after every successful deploy and opens the
 * pages, the config and each site photo (plus the common phone / computer sizes),
 * so Netlify's cache is filled before a real visitor comes. Without it the first
 * visitor after a deploy waited ~6 s per photo (Drive + resize; client,
 * 2027-01-02). Never fails the deploy — it only logs.
 */

interface Deploy {
  context?: string;
  ssl_url?: string;
  deploy_ssl_url?: string;
  links?: { alias?: string; permalink?: string };
}

/** Widths next/image asks for most (phones 2–3× screens, computers). */
const WIDTHS = [640, 828, 1080, 1920];

const warm = async (req: Request) => {
  let deploy: Deploy = {};
  try {
    deploy = ((await req.json()) as { payload?: Deploy }).payload ?? {};
  } catch {
    /* no body */
  }
  // The address visitors use: the main one for production, the branch one (e.g. staging) otherwise.
  const base = (deploy.context === "production" ? deploy.ssl_url : deploy.links?.alias ?? deploy.deploy_ssl_url) ?? process.env.URL;
  if (!base) return new Response("no url", { status: 200 });

  const get = (path: string, accept?: string) =>
    fetch(base + path, { headers: accept ? { accept } : {}, signal: AbortSignal.timeout(25_000) })
      .then(async (r) => {
        await r.arrayBuffer();
        return r.status;
      })
      .catch(() => 0);

  const started = Date.now();
  await Promise.all(["/", "/leagues"].map((p) => get(p)));
  let photos: string[] = [];
  try {
    const cfg = (await (await fetch(base + "/api/config", { signal: AbortSignal.timeout(25_000) })).json()) as {
      images?: { src?: string }[];
      events?: { image?: string }[];
      tableList?: { image?: string }[];
    };
    photos = [
      ...(cfg.images ?? []).map((i) => i.src),
      ...(cfg.events ?? []).map((e) => e.image),
      ...(cfg.tableList ?? []).map((t) => t.image),
    ].filter((s): s is string => !!s && s.startsWith("/api/images/"));
    photos = [...new Set(photos)];
  } catch {
    /* config unreachable: pages only */
  }
  // All at once: a function may be stopped after ~10 s, but requests already sent
  // still finish on Netlify's side and fill the cache.
  const sized = photos.flatMap((p) => WIDTHS.map((w) => `/_next/image?url=${encodeURIComponent(p)}&w=${w}&q=75`));
  await Promise.all([...photos.map((p) => get(p)), ...sized.map((p) => get(p, "image/webp,image/*"))]);
  console.info(`[warm] ${base}: ${photos.length} photos, ${sized.length} sizes in ${Math.round((Date.now() - started) / 1000)} s`);
  return new Response("ok", { status: 200 });
};

export default warm;
