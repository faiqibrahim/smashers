"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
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
  const bankReady = !!(config.bankAccountNumber && config.bankAccountTitle);
  return (
    <>
      <div className="rounded-[11px] border border-white/[0.08] bg-white/[0.03] px-3.5 py-3 text-[13.5px] leading-[1.7]">
        <div className="mb-1 font-mono text-[11px] tracking-[0.14em] text-[#9d9da6]">TRANSFER {money(total)} TO</div>
        {bankReady ? (
          <>
            <div>{config.bankName}</div>
            <div className="font-semibold">{config.bankAccountTitle}</div>
            <CopyRow label="Account no." value={config.bankAccountNumber} testId="bank-account" />
            {config.bankIban && <CopyRow label="IBAN" value={config.bankIban} testId="bank-iban" />}
            {config.bankQr && <PayQr src={config.bankQr} />}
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

/** "Account no. 0259… [COPY]" — tap COPY to put the number on the clipboard. */
function CopyRow({ label, value, testId }: { label: string; value: string; testId: string }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value.replace(/\s+/g, ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
      toast(`${label === "IBAN" ? "IBAN" : "Account number"} copied`, "info");
    } catch {
      toast("Couldn't copy — press and hold the number to copy it.", "error");
    }
  };
  return (
    <div className="mt-1 flex items-center justify-between gap-2">
      <span className="min-w-0">
        <span className="block font-mono text-[10.5px] tracking-[0.12em] text-[#9d9da6]">{label.toUpperCase()}</span>
        <span data-testid={testId} className="select-all break-all font-mono">
          {value}
        </span>
      </span>
      <button
        type="button"
        data-testid={`${testId}-copy`}
        onClick={() => void copy()}
        className={`shrink-0 rounded-md border px-2.5 py-1 font-mono text-[10.5px] tracking-[0.08em] transition-colors ${
          copied ? "border-[rgba(198,255,0,0.45)] text-[#c6ff00]" : "border-white/15 text-[#c8c8cf] hover:border-white/30"
        }`}
      >
        {copied ? "COPIED ✓" : "COPY"}
      </button>
    </div>
  );
}

/** The bank's payment QR (Settings `bankQr`): scan it from another phone, or tap to enlarge. */
function PayQr({ src }: { src: string }) {
  const [big, setBig] = useState(false);
  return (
    <div className="mt-3 flex items-center gap-3 border-t border-white/[0.08] pt-3">
      <button
        type="button"
        data-testid="bank-qr"
        onClick={() => setBig(true)}
        aria-label="Enlarge the payment QR code"
        className="relative h-[92px] w-[92px] shrink-0 overflow-hidden rounded-lg bg-white p-1"
      >
        <Image src={src} alt="Payment QR code" fill sizes="92px" className="object-contain" />
      </button>
      <div className="text-[12.5px] leading-[1.5] text-[#c8c8cf]">
        <b className="text-[#f4f4f2]">Pay by QR</b> — scan it in your banking app, or tap it to enlarge.
        <a href={src} download="smashers-payment-qr" className="mt-0.5 block font-mono text-[10.5px] tracking-[0.08em] text-[var(--orange-2)] underline-offset-2 hover:underline">
          SAVE QR
        </a>
      </div>
      {big &&
        createPortal(
          <div
            data-testid="bank-qr-big"
            role="dialog"
            aria-label="Payment QR code"
            onClick={() => setBig(false)}
            className="fixed inset-0 z-[200] flex flex-col items-center justify-center gap-4 bg-[rgba(6,6,8,0.96)] p-6 backdrop-blur-md"
          >
            <div className="relative aspect-square w-full max-w-[360px] rounded-2xl bg-white p-3">
              <Image src={src} alt="Payment QR code" fill sizes="360px" className="object-contain p-3" />
            </div>
            <span className="font-mono text-[11px] tracking-[0.14em] text-[#c8c8cf]">TAP ANYWHERE TO CLOSE</span>
          </div>,
          document.body,
        )}
    </div>
  );
}
