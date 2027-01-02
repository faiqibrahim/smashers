"use client";

import { useState } from "react";
import type { Quote } from "@/lib/data/types";
import { money } from "@/lib/format";
import { codeMessage } from "@/lib/discounts";

/**
 * Total block for the confirm modals: subtotal, the discount the server gave
 * (deal / promo code / membership), the total, and a promo-code field.
 * Discounts are decided server-side; this only shows the server's quote.
 */
export function PromoPrice({
  quote,
  fallbackTotal,
  appliedCode,
  onApply,
  loading,
  totalLabel = "Total",
  totalTestId = "modal-total",
  what = "booking",
  allowCode = true,
}: {
  quote: Quote | undefined;
  /** Shown until the quote arrives (the plain price). */
  fallbackTotal: number;
  appliedCode: string;
  onApply: (code: string) => void;
  loading: boolean;
  totalLabel?: string;
  totalTestId?: string;
  /** "booking" / "registration" — for the messages. */
  what?: string;
  /** Offer the "Have a promo code?" field (bookings only since 2026-12-06). */
  allowCode?: boolean;
}) {
  const [code, setCode] = useState(appliedCode);
  const [open, setOpen] = useState(!!appliedCode);
  const total = quote?.total ?? fallbackTotal;
  const status = appliedCode ? quote?.codeStatus : undefined;

  return (
    <>
      {quote && quote.discount > 0 && (
        <>
          <div className="flex items-center justify-between text-sm">
            <span className="text-[#9d9da6]">Subtotal</span>
            <span className="font-semibold">{money(quote.base)}</span>
          </div>
          <div className="flex items-center justify-between gap-3 text-sm" data-testid="discount-line">
            <span className="text-[#7dffc0]">{quote.label}</span>
            <span className="font-semibold text-[#7dffc0]">−{money(quote.discount)}</span>
          </div>
        </>
      )}
      <div className="mt-[3px] flex items-center justify-between border-t border-white/10 pt-[9px] text-[15px]">
        <span className="text-[#9d9da6]">{totalLabel}</span>
        <span data-testid={totalTestId} className="font-display text-[22px] text-[var(--orange-2)]">
          {money(total)}
        </span>
      </div>

      {allowCode && (
      <div className="mt-1">
        {!open ? (
          <button
            type="button"
            data-testid="promo-toggle"
            onClick={() => setOpen(true)}
            className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#9d9da6] underline decoration-dotted underline-offset-4 hover:text-[var(--orange-2)]"
          >
            Have a promo code?
          </button>
        ) : (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              onApply(code.trim());
            }}
          >
            <input
              data-testid="promo-input"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Promo code"
              aria-label="Promo code"
              maxLength={40}
              autoCapitalize="characters"
              className="min-w-[150px] flex-1 rounded-lg border border-white/[0.12] bg-white/[0.03] px-3 py-2 font-mono text-[13px] uppercase tracking-[0.08em] text-[var(--text)] outline-none focus:border-[var(--orange-2)]"
            />
            <button
              type="submit"
              data-testid="promo-apply"
              disabled={loading}
              className="rounded-lg border border-white/15 bg-white/[0.06] px-3.5 text-[13px] font-semibold transition-colors hover:border-[var(--orange-2)] hover:text-[var(--orange-2)] disabled:opacity-60"
            >
              {loading ? "…" : "Apply"}
            </button>
            <button
              type="button"
              data-testid="promo-cancel"
              aria-label="Close promo code and go back"
              onClick={() => {
                // Back to the plain booking view: drop the field and any code.
                setOpen(false);
                setCode("");
                if (appliedCode) onApply("");
              }}
              className="rounded-lg border border-white/15 px-3 text-[13px] font-semibold text-[#c8c8cf] transition-colors hover:border-white/30"
            >
              ← Back
            </button>
          </form>
        )}
        {open && status && status !== "none" && (
          <div
            role="status"
            data-testid="promo-status"
            className={`mt-1.5 text-[12.5px] ${status === "applied" ? "text-[#7dffc0]" : "text-[#ffb38a]"}`}
          >
            {status === "applied"
              ? `Code ${appliedCode} applied.`
              : status === "not-better"
                ? `You already get a bigger discount, so code ${appliedCode} isn't needed.`
                : codeMessage(status, appliedCode, what)}
          </div>
        )}
      </div>
      )}
    </>
  );
}
