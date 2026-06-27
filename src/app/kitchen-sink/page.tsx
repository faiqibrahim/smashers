"use client";

/**
 * Visual verification of every `components/ui` primitive in both themes. Dev aid
 * for Phase 3 (docs/10-port-plan.md) — not part of either product surface.
 */

import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  ChipToggleGroup,
  Eyebrow,
  Field,
  Input,
  LiveDot,
  Modal,
  SegmentedTabs,
  Select,
  StatBlock,
  StatusPill,
  Stepper,
  Textarea,
  ToastProvider,
  useToast,
} from "@/components/ui";
import { minLabel } from "@/lib/time";

const WEEKDAYS = [
  { value: 0, label: "Su" },
  { value: 1, label: "Mo" },
  { value: 2, label: "Tu" },
  { value: 3, label: "We" },
  { value: 4, label: "Th" },
  { value: 5, label: "Fr" },
  { value: 6, label: "Sa" },
];

function ToastButtons() {
  const { toast } = useToast();
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="subtle" onClick={() => toast("Booking confirmed", "success")}>
        Success
      </Button>
      <Button size="sm" variant="subtle" onClick={() => toast("Heads up", "warn")}>
        Warn
      </Button>
      <Button size="sm" variant="subtle" onClick={() => toast("Something failed", "error")}>
        Error
      </Button>
    </div>
  );
}

function Showcase({
  themeClass,
  name,
}: {
  themeClass: "theme-customer" | "theme-staff";
  name: string;
}) {
  const [tab, setTab] = useState<"login" | "signup">("login");
  const [start, setStart] = useState(1080);
  const [players, setPlayers] = useState(2);
  const [days, setDays] = useState<number[]>([5]);
  const [tables, setTables] = useState<number[]>([1, 2]);
  const [open, setOpen] = useState(false);

  return (
    <ToastProvider>
      <section className={`${themeClass} bg-[var(--bg)] text-[var(--text)]`}>
        <div className="mx-auto flex max-w-3xl flex-col gap-7 px-6 py-12">
          <header className="flex items-center justify-between">
            <h2 className="font-display text-3xl uppercase">{name}</h2>
            <LiveDot label="Open now" />
          </header>

          <Block title="Buttons">
            <div className="flex flex-wrap items-center gap-3">
              <Button>Primary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="subtle">Subtle</Button>
              <Button loading>Loading</Button>
              <Button disabled>Disabled</Button>
              <Button size="sm">Small</Button>
              <Button size="lg">Large</Button>
            </div>
          </Block>

          <Block title="Typography">
            <Eyebrow index="01">Rates</Eyebrow>
            <div className="flex gap-8">
              <StatBlock value="2K+" label="Members" />
              <StatBlock value="4.9★" label="Player rated" />
              <StatBlock value="8" label="Pro tables" />
            </div>
          </Block>

          <Block title="Badges & status">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="member">Member</Badge>
              <Badge tone="walkin">Walk-in</Badge>
              <Badge tone="brand">VIP</Badge>
              <StatusPill status="confirmed" />
              <StatusPill status="cancelled" />
              <StatusPill status="no-show" />
            </div>
          </Block>

          <Block title="Segmented tabs">
            <SegmentedTabs
              options={[
                { value: "login", label: "Log in" },
                { value: "signup", label: "Sign up" },
              ]}
              value={tab}
              onChange={setTab}
            />
          </Block>

          <Block title="Steppers">
            <div className="flex flex-wrap gap-8">
              <Stepper value={start} min={540} max={1500} step={30} onChange={setStart} format={minLabel} ariaLabel="Start time" />
              <Stepper value={players} min={1} max={4} onChange={setPlayers} ariaLabel="Players" />
            </div>
          </Block>

          <Block title="Chip toggles">
            <ChipToggleGroup options={WEEKDAYS} selected={days} onChange={setDays} ariaLabel="Weekdays" />
            <ChipToggleGroup
              options={Array.from({ length: 8 }, (_, i) => ({ value: i + 1, label: String(i + 1) }))}
              selected={tables}
              disabled={[7, 8]}
              onChange={setTables}
              ariaLabel="Tables"
            />
          </Block>

          <Block title="Form controls">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Phone" htmlFor={`${name}-phone`}>
                <Input id={`${name}-phone`} placeholder="03001234567" />
              </Field>
              <Field label="Duration" htmlFor={`${name}-dur`}>
                <Select id={`${name}-dur`} defaultValue="1">
                  <option value="0.5">30 min</option>
                  <option value="1">1 hr</option>
                  <option value="1.5">1 hr 30 min</option>
                </Select>
              </Field>
              <Field label="Notes" hint="Optional" className="sm:col-span-2" htmlFor={`${name}-notes`}>
                <Textarea id={`${name}-notes`} placeholder="Anything we should know?" />
              </Field>
            </div>
          </Block>

          <Block title="Card / Modal / Toast">
            <Card hover className="max-w-sm">
              <Eyebrow>Friday Night Smash</Eyebrow>
              <p className="mt-2 text-sm text-[var(--text-muted)]">
                Weekly knockout. 32 players, single elimination.
              </p>
            </Card>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => setOpen(true)}>Open modal</Button>
              <ToastButtons />
            </div>
            <Modal open={open} onClose={() => setOpen(false)} title="Confirm booking" themeClass={themeClass}>
              <p className="text-sm text-[var(--text-muted)]">
                Table 1 & 2 · today · 6:00 PM · 1 hr · 2 players.
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={() => setOpen(false)}>Confirm</Button>
              </div>
            </Modal>
          </Block>
        </div>
      </section>
    </ToastProvider>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 border-t border-[var(--hairline)] pt-5">
      <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--text-faint)]">
        {title}
      </span>
      {children}
    </div>
  );
}

export default function KitchenSink() {
  return (
    <main>
      <Showcase themeClass="theme-customer" name="Customer" />
      <Showcase themeClass="theme-staff" name="Staff" />
    </main>
  );
}
