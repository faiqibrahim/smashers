import type { ReactNode } from "react";

/**
 * Section heading, style "B" (client pick 2026-12-26): a short orange line
 * before a grey label, a calmer Anton title (wrap one word in `<em>` to make it
 * orange) and an optional one-line explanation under it. `extra` sits after
 * the label (e.g. the live dot); `as="h1"` for a page's own title.
 */
export function SectionTitle({
  label,
  children,
  sub,
  extra,
  as: Tag = "h2",
  size = "section",
}: {
  label: string;
  children: ReactNode;
  sub?: ReactNode;
  extra?: ReactNode;
  as?: "h1" | "h2";
  size?: "section" | "page";
}) {
  return (
    <div>
      <div className="mb-3.5 flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.22em] text-[#9d9da6]">
        <span aria-hidden className="h-[2px] w-7 shrink-0 rounded-full bg-[var(--orange)]" />
        {label}
        {extra}
      </div>
      <Tag
        className={`font-display uppercase leading-none tracking-[0.005em] [&_em]:not-italic [&_em]:text-[var(--orange)] ${
          size === "page" ? "text-[clamp(44px,8vw,96px)] leading-[0.92]" : "text-[clamp(28px,4.4vw,54px)]"
        }`}
      >
        {children}
      </Tag>
      {sub && <p className="mt-2.5 max-w-[540px] text-[14px] leading-[1.55] text-[#9d9da6] sm:mt-3 sm:text-[15px]">{sub}</p>}
    </div>
  );
}
