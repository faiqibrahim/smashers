import type { BookingView, CellState, GridCell, TableHead } from "@/lib/grid";

/** Closed tables (Maintenance tab): hatched, so they read differently from bookings. */
const CLOSED_BG = "repeating-linear-gradient(45deg,var(--cell-maintenance) 0 4px,#24242a 4px 8px)";

const LEGEND: { label: string; swatch: string }[] = [
  { label: "In slot", swatch: "rgba(255,94,26,.3)" },
  { label: "Picked", swatch: "#ff5e1a" },
  { label: "Booked", swatch: "#26262d" },
  { label: "Event", swatch: "#2f86d8" },
  { label: "Closed", swatch: CLOSED_BG },
];

/** Background for a grid cell by state (event cells carry their own color). */
function cellBg(state: CellState, color?: string): string {
  switch (state) {
    case "event":
      return (color ?? "#2f86d8") + "cc";
    case "maintenance":
      return CLOSED_BG;
    case "booked":
      return "var(--cell-booked)";
    case "picked":
      return "var(--orange)";
    case "in-slot":
      return "rgba(255,94,26,.14)";
    default:
      return "rgba(255,255,255,.025)";
  }
}

/**
 * The interactive grid: rows = 30-min slots, columns = tables. Tap an open cell
 * to set the start + pick that table; tap a table header to add/remove it.
 */
export function BookingGrid({
  view,
  tablesN,
  onPickCell,
  onToggleTable,
}: {
  view: BookingView;
  tablesN: number;
  onPickCell: (table: number, slot: number) => void;
  onToggleTable: (table: number) => void;
}) {
  const gridCols = `58px repeat(${tablesN},minmax(50px,1fr))`;
  // Few tables fit any screen; many tables scroll sideways.
  const minWidth = tablesN > 4 ? 560 : undefined;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#9d9da6]">
          Tap a slot to start · tap tables to add
        </div>
        <div className="flex flex-wrap gap-3 font-mono text-[10px] tracking-[0.06em] text-[#9d9da6]">
          {LEGEND.map((l) => (
            <span key={l.label} className="flex items-center gap-1.5">
              <span className="h-[9px] w-[9px] rounded-[3px]" style={{ background: l.swatch }} />
              {l.label}
            </span>
          ))}
        </div>
      </div>

      <div className="max-h-[432px] overflow-auto rounded-[14px] border border-white/[0.08] bg-[#0d0d11]">
        <div style={{ minWidth }}>
          {/* Header: TIME + table toggles */}
          <div
            className="sticky top-0 z-[4] grid bg-[#0d0d11]"
            style={{ gridTemplateColumns: gridCols }}
          >
            <div className="sticky left-0 z-[5] flex min-h-[34px] items-center justify-center border-b border-r border-white/[0.08] bg-[#0d0d11] font-mono text-[9px] tracking-[0.1em] text-[#6b6b74]">
              TIME
            </div>
            {view.tableHeads.map((th) => (
              <TableHeadButton key={th.table} head={th} onToggle={onToggleTable} />
            ))}
          </div>

          {/* Slot rows */}
          {view.rows.map((row) => (
            <div key={row.slot} className="grid" style={{ gridTemplateColumns: gridCols }}>
              <div
                className="sticky left-0 z-[2] flex h-7 items-center justify-end border-b border-r border-white/[0.05] bg-[#0d0d11] pr-2.5 font-mono text-[10px]"
                style={{ color: row.onHour ? "#c8c8cf" : "#56565e" }}
              >
                {row.axisLabel}
              </div>
              {row.cells.map((cell) => (
                <Cell key={cell.table} cell={cell} onPick={onPickCell} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function TableHeadButton({
  head,
  onToggle,
}: {
  head: TableHead;
  onToggle: (table: number) => void;
}) {
  const bg = head.selected
    ? "var(--orange)"
    : head.available
      ? "rgba(255,255,255,.05)"
      : "rgba(255,255,255,.015)";
  const color = head.selected ? "#0a0a0c" : head.available ? "var(--text)" : "#55555c";
  return (
    <button
      type="button"
      title={head.size ? `${head.label} · court ${head.size} · tap to add or remove` : "Add or remove this table"}
      data-testid={`thead-${head.table}`}
      disabled={!head.available}
      onClick={() => onToggle(head.table)}
      className="flex min-h-[34px] flex-col items-center justify-center border-b border-l border-white/[0.05] border-b-white/10 px-1 py-1.5 text-center font-display text-[13px] leading-tight transition-[background] disabled:cursor-not-allowed"
      style={{ background: bg, color, cursor: head.available ? "pointer" : "not-allowed" }}
    >
      <span>{head.label}</span>
      {head.size && (
        <span className="mt-0.5 font-mono text-[9px] font-normal tracking-[0.02em] opacity-70">{head.size}</span>
      )}
    </button>
  );
}

function Cell({ cell, onPick }: { cell: GridCell; onPick: (table: number, slot: number) => void }) {
  return (
    <div
      title={cell.title}
      data-testid={`cell-${cell.table}-${cell.slot}`}
      data-state={cell.state}
      onClick={cell.selectable ? () => onPick(cell.table, cell.slot) : undefined}
      className="h-7 border-b border-r border-white/[0.04] transition-[filter] hover:brightness-125"
      style={{ background: cellBg(cell.state, cell.color), cursor: cell.selectable ? "pointer" : "default" }}
    />
  );
}
