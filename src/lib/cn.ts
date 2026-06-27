/** Join truthy class names. Minimal — no Tailwind-conflict resolution needed yet. */
export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}
