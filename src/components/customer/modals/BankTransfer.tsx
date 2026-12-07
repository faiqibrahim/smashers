"use client";

import type { Config } from "@/types";
import { useToast } from "@/components/ui";
import { money } from "@/lib/format";

/**
 * "Transfer Rs X to …" bank details (Settings tab) + the payment-screenshot
 * picker. Shared by table bookings and event registrations
 * (docs/14-whatsapp-booking.md).
 */
export function BankTransfer({
  config,
  total,
  file,
  onFile,
  testId = "book-file",
}: {
  config: Config;
  total: number;
  file: File | null;
  onFile: (f: File | null) => void;
  testId?: string;
}) {
  const { toast } = useToast();
  const bankReady = !!(config.bankAccountNumber && config.bankAccountTitle);
  return (
    <>
      <div className="rounded-[11px] border border-white/[0.08] bg-white/[0.03] px-3.5 py-3 text-[13.5px] leading-[1.7]">
        <div className="mb-1 font-mono text-[11px] tracking-[0.14em] text-[#9d9da6]">TRANSFER {money(total)} TO</div>
        {bankReady ? (
          <>
            <div>{config.bankName}</div>
            <div className="font-semibold">{config.bankAccountTitle}</div>
            <div className="flex items-center justify-between gap-2">
              <span data-testid="bank-account" className="select-all break-words font-mono">
                {config.bankAccountNumber}
              </span>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(config.bankAccountNumber);
                  toast("Account number copied", "info");
                }}
                className="shrink-0 rounded-md border border-white/15 px-2 py-1 font-mono text-[10.5px] tracking-[0.08em] text-[#c8c8cf] hover:border-white/30"
              >
                COPY
              </button>
            </div>
          </>
        ) : (
          <div className="text-[#9d9da6]">Bank details coming soon — contact us on {config.contactPhone}.</div>
        )}
      </div>
      <label
        className={`flex cursor-pointer items-center gap-3 rounded-[11px] border border-dashed px-3.5 py-3 text-[13.5px] transition-colors ${
          file ? "border-[rgba(198,255,0,0.35)] bg-[rgba(198,255,0,0.05)]" : "border-white/20 hover:border-white/35"
        }`}
      >
        <span className="text-lg">{file ? "✓" : "⬆"}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-[#f4f4f2]">
            {file ? "Screenshot attached" : "Attach your payment screenshot"}
          </span>
          <span className="block truncate text-[12px] text-[#9d9da6]">{file ? file.name : "JPG, PNG or HEIC"}</span>
        </span>
        <input
          data-testid={testId}
          type="file"
          accept="image/*"
          onChange={(e) => onFile(e.target.files?.[0] ?? null)}
          className="sr-only"
        />
      </label>
    </>
  );
}
