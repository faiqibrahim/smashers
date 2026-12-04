"use client";

import { useState } from "react";
import { useStaffLogin } from "@/lib/hooks";
import { useToast } from "@/components/ui";
import { ModalShell, ModalError } from "./ModalShell";

/**
 * Staff passcode (env `STAFF_PASSCODE`, checked server-side). Unlocking shows
 * customers' names on the booking chart on this device for 12 hours; it
 * changes nothing else — staff still manage everything in the Google Sheet.
 */
export function StaffModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const login = useStaffLogin();
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");

  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPass("");
      setErr("");
    }
  }

  const submit = () => {
    if (!pass || login.isPending) return;
    setErr("");
    login.mutate(pass, {
      onSuccess: (ok) => {
        if (!ok) {
          setErr("That passcode isn't right.");
          return;
        }
        toast("Staff view on — names show on the booking chart", "success");
        onClose();
      },
      onError: (e) => setErr(e.message),
    });
  };

  return (
    <ModalShell open={open} onClose={onClose} testId="staff-modal">
      <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--orange-2)]">
        Staff
      </div>
      <h3 className="mb-2 font-display text-[26px] uppercase">Staff view</h3>
      <p className="mb-5 text-[13.5px] text-[#9d9da6]">
        Shows who booked each slot on the booking chart, on this device only.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          type="password"
          data-testid="staff-pass"
          autoComplete="current-password"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          placeholder="Staff passcode"
          aria-label="Staff passcode"
          className="w-full rounded-xl border border-white/[0.12] bg-white/[0.03] px-4 py-3 text-[15px] text-[var(--text)] outline-none focus:border-[var(--orange-2)]"
        />
        <ModalError message={err} />
        <button
          type="submit"
          data-testid="staff-unlock"
          disabled={!pass || login.isPending}
          className="mt-4 w-full rounded-xl bg-[var(--orange)] p-[14px] text-base font-bold text-[#0a0a0c] disabled:opacity-60"
        >
          {login.isPending ? "Checking…" : "Unlock staff view"}
        </button>
      </form>
    </ModalShell>
  );
}
