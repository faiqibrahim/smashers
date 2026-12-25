/**
 * Accounting sync rules: which vouchers a booking, a cancellation, a payment or
 * an event registration produces, in the accountant's own conventions (read
 * from the books, 2026-12):
 *
 *   Played session   SJV  Dr <customer>          Cr Table 1 / Table 2
 *                         "Played at Table 1 From 9:00 PM To 10:00 PM"
 *   Event day        SJV  Dr <customer>          Cr Leagues / Training Session
 *                         "Participated in <event> November 29, 2026"
 *   Cancelled        JV   the SJV reversed       "Reversal of SJV 2701 (booking cancelled) …"
 *   Paid online      BRV  Dr <bank>              Cr <customer>
 *                         "Bank Transfer Agst SJV 2701 - online booking (ref b1796…)"
 *   Refund           JV   the BRV reversed       "Reversal of BRV 2702 (refund - booking cancelled) …"
 *
 * A BRV is posted only for money actually received: a bank-transfer screenshot
 * that staff (or the 15-min auto-confirm) accepted — dated the day it was
 * confirmed, in the bank account named by Settings `receiptAccount`.
 * Amounts are the net price (after any discount); a discount is named in the
 * narration, like the accountant's "fee is waive off" notes. Pure functions —
 * the service decides when to post, the ledger writes.
 */

import type { ArenaEvent, Booking, Config, Registration } from "@/types";
import { addDaysISO } from "@/lib/date";
import { clockLabel } from "@/lib/time";
import { sessionFor } from "@/lib/pricing";
import { parseBool, parseDate, type Row } from "./codec";
import type { JournalLine, Voucher } from "./ledger";

export interface AccountingSettings {
  /** Settings `accountingSync` = TRUE **and** `accountingFrom` set. */
  enabled: boolean;
  /** Only bookings / registrations / sign-ups created on or after this date are posted. */
  from: string;
  /** Chart of Accounts category for new customer accounts. */
  customerCategory: string;
  /** The bank account receipts go to (Settings `receiptAccount`, a Chart of Accounts name); blank = no BRVs yet. */
  receiptAccount: string;
}

/** Read the (server-only) accounting keys from the Settings tab. */
export function accountingSettings(settings: Row[]): AccountingSettings {
  const get = (key: string) =>
    (settings.find((r) => (r.key ?? "").trim() === key)?.value ?? "").trim();
  const from = parseDate(get("accountingFrom")) ?? "";
  return {
    enabled: parseBool(get("accountingSync")) && !!from,
    from,
    customerCategory: get("customerCategory") || "Current Assets",
    receiptAccount: get("receiptAccount"),
  };
}

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** "2026-11-29" → "November 29, 2026" (the accountant's narration style). */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${String(d).padStart(2, "0")}, ${y}`;
}

/** The calendar date a session is played on (a 12:15 AM start is the next morning). */
export function playDate(dateISO: string, startMin: number): string {
  return startMin >= 1440 ? addDaysISO(dateISO, 1) : dateISO;
}

/** The revenue account for a table (Tables `account`, else "Table N"). */
export function tableAccount(cfg: Config, table: number): string {
  return cfg.tableList.find((t) => t.number === table)?.account?.trim() || `Table ${table}`;
}

/** Split `total` across `n` parts in whole rupees (remainder on the first part). */
export function splitAmount(total: number, n: number): number[] {
  const each = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => (i === 0 ? total - each * (n - 1) : each));
}

function discountNote(base: number | undefined, total: number, deal: string | undefined): string {
  if (!deal || base == null || base <= total) return "";
  return ` (${deal}: Rs ${(base - total).toLocaleString("en-US")} discount)`;
}

/** "Played at Table 1 From 9:00 PM To 10:00 PM". */
export function bookingNarration(cfg: Config, b: Booking): string {
  const tables = [...b.tables].sort((x, y) => x - y).map((t) => tableAccount(cfg, t));
  const session = b.session ? sessionFor(cfg, b.session)?.label : "";
  return (
    `Played at ${tables.join(" & ")} From ${clockLabel(b.startMin)} To ${clockLabel(b.endMin)}` +
    (session ? `, ${session}` : "") +
    discountNote(b.baseTotal, b.total, b.deal) +
    " - online booking"
  );
}

/** SJV for a booked session: the customer owes the price; each table's revenue account earns its share. */
export function bookingSale(cfg: Config, b: Booking, customerAccount: string): Voucher {
  const tables = [...b.tables].sort((x, y) => x - y);
  const shares = splitAmount(b.total, tables.length);
  return {
    dateISO: playDate(b.dateISO, b.startMin),
    type: "SJV",
    narration: bookingNarration(cfg, b),
    lines: [
      { account: customerAccount, debit: b.total },
      ...tables.map((t, i) => ({ account: tableAccount(cfg, t), credit: shares[i] })),
    ],
  };
}

/** "Participated in Ranking League December 05, 2026". */
export function registrationNarration(event: ArenaEvent, dateISO: string, reg: Registration): string {
  return `Participated in ${event.title} ${longDate(dateISO)}` + (reg.deal ? ` (${reg.deal})` : "") + " - online registration";
}

/** One SJV per event day (dated that day), like the accountant posts each league day. */
export function registrationSales(event: ArenaEvent, reg: Registration, customerAccount: string): Voucher[] {
  const dates = reg.dates ?? [];
  const account = event.account?.trim();
  if (!dates.length || !account) return [];
  const amounts = splitAmount(reg.total ?? 0, dates.length);
  return dates.map((d, i) => ({
    dateISO: d,
    type: "SJV" as const,
    narration: registrationNarration(event, d, reg),
    lines: [
      { account: customerAccount, debit: amounts[i] },
      { account, credit: amounts[i] },
    ],
  }));
}

/** JV undoing a posted SJV (debits ↔ credits), dated the day it's cancelled. */
export function reversal(sale: Voucher, saleNo: number, todayISO: string, why: string): Voucher {
  return {
    dateISO: todayISO,
    type: "JV",
    narration: `Reversal of SJV ${saleNo} (${why}): ${sale.narration}`,
    lines: sale.lines.map(
      (l): JournalLine => ({ account: l.account, debit: l.credit, credit: l.debit }),
    ),
  };
}

/** Was this booking / registration paid online and accepted (so money reached the bank)? */
export function paidOnline(x: { status: string; submittedAt?: string; total?: number }): boolean {
  return x.status !== "denied" && !!x.submittedAt && (x.total ?? 0) > 0;
}

/**
 * BRV for a bank transfer the club accepted: Dr the bank, Cr the customer,
 * dated the day it was confirmed. The narration names the sale vouchers and the
 * booking / registration id, so the SJV and BRV can be matched (client, 2026-12-25).
 */
export function receipt(args: {
  dateISO: string;
  amount: number;
  bankAccount: string;
  customerAccount: string;
  saleNos: number[];
  what: string;
  ref: string;
}): Voucher {
  const agst = args.saleNos.length ? `SJV ${args.saleNos.join(", ")}` : args.what;
  return {
    dateISO: args.dateISO,
    type: "BRV",
    narration: `Bank Transfer Agst ${agst} - ${args.what} (ref ${args.ref})`,
    lines: [
      { account: args.bankAccount, debit: args.amount },
      { account: args.customerAccount, credit: args.amount },
    ],
  };
}

/** JV undoing a posted BRV when the money is refunded (debits ↔ credits), dated the day it's cancelled. */
export function refund(brv: Voucher, brvNo: number, todayISO: string, why: string): Voucher {
  return {
    dateISO: todayISO,
    type: "JV",
    narration: `Reversal of BRV ${brvNo} (refund - ${why}): ${brv.narration}`,
    lines: brv.lines.map((l): JournalLine => ({ account: l.account, debit: l.credit, credit: l.debit })),
  };
}

/**
 * The account name for a customer: their exact name when that's free in the
 * Chart of Accounts (or already theirs — an imported customer), else the name
 * plus the phone's last 4 digits so two people never share a ledger.
 */
export function customerAccountName(
  first: string,
  last: string,
  phone: string,
  existing: Set<string>,
  ownsExactName: boolean,
): { name: string; isNew: boolean } {
  const name = `${first} ${last}`.trim().replace(/\s+/g, " ") || phone;
  if (existing.has(name)) {
    if (ownsExactName) return { name, isNew: false };
    const alt = `${name} (${phone.slice(-4) || "new"})`;
    return { name: alt, isNew: !existing.has(alt) };
  }
  return { name, isNew: true };
}

/** Epoch ms from an app id ("b1764862800000-x1y2z3"), else null. */
export function idTime(id: string): number | null {
  const m = /^[a-z](\d{12,14})-/.exec(id);
  return m ? Number(m[1]) : null;
}
