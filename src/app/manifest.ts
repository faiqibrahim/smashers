import type { MetadataRoute } from "next";

/**
 * Web app manifest (client, 2026-12-26): the site can be installed as an app
 * ("Add to Home Screen") — free, no app store; it opens full screen with the
 * Smashers icon. Served at /manifest.webmanifest.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Smashers Table Tennis Club",
    short_name: "Smashers",
    description: "Book a table, see what's free now, leagues and rankings — Smashers Table Tennis Club, Wapda Town, Lahore.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0a0a0c",
    theme_color: "#0a0a0c",
    categories: ["sports", "lifestyle"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Book a table", url: "/#booking" },
      { name: "Rankings", url: "/leagues" },
    ],
  };
}
