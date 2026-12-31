import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Blocks,
  ChartNoAxesCombined,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  LayoutDashboard,
  Menu,
  Package,
  PanelLeftClose,
  Search,
  Settings,
  ShoppingBag,
  Users,
  UsersRound,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

/* Types */
export type DashboardRange = "7d" | "30d" | "90d" | "12m";
export type OrderStatus = "paid" | "pending" | "refunded" | "failed";

export interface DashboardOrder {
  id: string;
  customer: string;
  email: string;
  status: OrderStatus;
  channel: string;
  date: string;
  amount: number; // minor units (cents)
}

/* Sample data */
export const DASHBOARD_ORDERS: DashboardOrder[] = [
  { id: "HL-48213", customer: "Maren Okafor", email: "maren@fieldnote.studio", status: "paid", channel: "Direct", date: "2026-10-08", amount: 24800 },
  { id: "HL-48212", customer: "Tomás Reyes", email: "tomas@kilnworks.co", status: "pending", channel: "Partner", date: "2026-10-08", amount: 112000 },
  { id: "HL-48211", customer: "Ines Halvorsen", email: "ines@northpier.no", status: "paid", channel: "Organic", date: "2026-10-07", amount: 8900 },
  { id: "HL-48210", customer: "Dev Raman", email: "dev@quietloop.io", status: "refunded", channel: "Paid social", date: "2026-10-07", amount: 31250 },
  { id: "HL-48209", customer: "Aiko Brandt", email: "aiko@lumenhaus.de", status: "paid", channel: "Direct", date: "2026-10-06", amount: 243000 },
  { id: "HL-48208", customer: "Callum Ferris", email: "callum@saltmarsh.co.uk", status: "failed", channel: "Email", date: "2026-10-06", amount: 6400 },
  { id: "HL-48207", customer: "Noor Al-Sayed", email: "noor@cedarline.ae", status: "paid", channel: "Organic", date: "2026-10-05", amount: 57500 },
  { id: "HL-48206", customer: "Pia Lindqvist", email: "pia@arkivet.se", status: "paid", channel: "Partner", date: "2026-10-05", amount: 186000 },
  { id: "HL-48205", customer: "Jonah Whitfield", email: "jonah@brightwater.ca", status: "pending", channel: "Direct", date: "2026-10-04", amount: 42000 },
  { id: "HL-48204", customer: "Sofia Marchetti", email: "sofia@vetro.it", status: "paid", channel: "Email", date: "2026-10-04", amount: 15600 },
  { id: "HL-48203", customer: "Kwame Asante", email: "kwame@goldcoast.dev", status: "paid", channel: "Paid social", date: "2026-10-03", amount: 99000 },
  { id: "HL-48202", customer: "Elodie Garnier", email: "elodie@atelier-gris.fr", status: "refunded", channel: "Direct", date: "2026-10-03", amount: 21000 },
  { id: "HL-48201", customer: "Hugo Ferreira", email: "hugo@marfim.pt", status: "paid", channel: "Organic", date: "2026-10-02", amount: 315000 },
  { id: "HL-48200", customer: "Yara Lindgren", email: "yara@polarlab.fi", status: "paid", channel: "Partner", date: "2026-10-02", amount: 74000 },
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ANCHOR = Date.UTC(2026, 9, 8);
const DAY = 86400000;
const PAGE_SIZE = 6;

const RANGE_SHAPE: Record<DashboardRange, { count: number; seed: number; base: number; unit: "day" | "week" | "month" }> = {
  "7d": { count: 7, seed: 7, base: 18400, unit: "day" },
  "30d": { count: 30, seed: 30, base: 17600, unit: "day" },
  "90d": { count: 13, seed: 90, base: 121000, unit: "week" },
  "12m": { count: 12, seed: 12, base: 486000, unit: "month" },
};

const RANGES: { id: DashboardRange; label: string; long: string }[] = [
  { id: "7d", label: "7D", long: "Last 7 days" },
  { id: "30d", label: "30D", long: "Last 30 days" },
  { id: "90d", label: "90D", long: "Last 90 days" },
  { id: "12m", label: "12M", long: "Last 12 months" },
];

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DashboardPoint { label: string; tick: string; current: number; previous: number; }
export interface DashboardKpi { id: string; label: string; value: number; previous: number; format: "currency" | "number" | "percent"; lowerIsBetter?: boolean; spark: number[]; }
export interface DashboardSeries {
  points: DashboardPoint[];
  kpis: DashboardKpi[];
  channels: { label: string; value: number }[];
}

export function sampleDashboardSeries(range: DashboardRange): DashboardSeries {
  const { count, seed, base, unit } = RANGE_SHAPE[range];
  const rand = mulberry32(seed);
  const points: DashboardPoint[] = [];
  let level = base * 0.86;
  let prevLevel = base * 0.8;
  for (let i = 0; i < count; i += 1) {
    const progress = i / Math.max(1, count - 1);
    const weekly = unit === "day" ? Math.sin(((i + 2) / 7) * Math.PI * 2) * 0.07 : 0;
    level = level * (1 + (rand() - 0.42) * 0.09) + base * 0.012;
    prevLevel = prevLevel * (1 + (rand() - 0.47) * 0.08) + base * 0.006;
    const current = Math.round(level * (1 + weekly) * (0.94 + progress * 0.12));
    const previous = Math.round(prevLevel * (1 + weekly * 0.8));
    let label: string;
    let tick: string;
    if (unit === "month") {
      const m = (9 - (count - 1 - i) + 24) % 12;
      const y = 2026 - (9 - (count - 1 - i) < 0 ? 1 : 0);
      label = `${MONTHS[m]} ${y}`;
      tick = MONTHS[m];
    } else {
      const step = unit === "week" ? 7 : 1;
      const d = new Date(ANCHOR - (count - 1 - i) * step * DAY);
      const day = d.getUTCDate();
      const month = MONTHS[d.getUTCMonth()];
      const year = d.getUTCFullYear();
      label = unit === "week" ? `Week of ${month} ${day}` : `${month} ${day}, ${year}`;
      tick = `${month} ${day}`;
    }
    points.push({ label, tick, current, previous });
  }
  const revenue = points.reduce((s, p) => s + p.current, 0);
  const revenuePrev = points.reduce((s, p) => s + p.previous, 0);
  const scale = revenue / 520000;
  const spark = (k: number, drift: number) => {
    const r = mulberry32(seed * 31 + k);
    let v = 50;
    return Array.from({ length: 14 }, () => (v = Math.max(8, v + (r() - 0.5 + drift) * 14)));
  };
  return {
    points,
    kpis: [
      { id: "revenue", label: "Net revenue", value: revenue, previous: revenuePrev, format: "currency", spark: points.slice(-14).map((p) => p.current) },
      { id: "customers", label: "Active customers", value: Math.round(2380 * Math.sqrt(scale)), previous: Math.round(2210 * Math.sqrt(scale)), format: "number", spark: spark(1, 0.12) },
      { id: "conversion", label: "Conversion", value: 3.84 + (seed % 5) * 0.07, previous: 3.62, format: "percent", spark: spark(2, 0.06) },
      { id: "churn", label: "Churn", value: 1.92 - (seed % 3) * 0.08, previous: 2.31, format: "percent", lowerIsBetter: true, spark: spark(3, -0.1) },
    ],
    channels: [
      { label: "Direct", value: Math.round(revenue * 0.34) },
      { label: "Organic search", value: Math.round(revenue * 0.27) },
      { label: "Partner", value: Math.round(revenue * 0.19) },
      { label: "Email", value: Math.round(revenue * 0.12) },
      { label: "Paid social", value: Math.round(revenue * 0.08) },
    ],
  };
}

/* Formatting */
const money0 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const money2 = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });
const numFmt = new Intl.NumberFormat("en-US");

function kpiFormat(value: number, format: DashboardKpi["format"]) {
  if (format === "currency") return money0.format(value);
  if (format === "percent") return `${value.toFixed(2)}%`;
  return numFmt.format(value);
}

function orderDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/* Icons */
const NAV_MAIN = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "analytics", label: "Analytics", icon: ChartNoAxesCombined },
  { id: "orders", label: "Orders", icon: ShoppingBag, badge: "12" },
  { id: "customers", label: "Customers", icon: Users },
  { id: "products", label: "Products", icon: Package },
  { id: "reports", label: "Reports", icon: FileText },
];
const NAV_WORKSPACE = [
  { id: "team", label: "Team", icon: UsersRound },
  { id: "integrations", label: "Integrations", icon: Blocks, badge: "New" },
  { id: "settings", label: "Settings", icon: Settings },
];

const STATUS_STYLE: Record<OrderStatus, string> = {
  paid: "bg-bjork-good-soft text-bjork-good",
  pending: "bg-bjork-warn-soft text-bjork-warn",
  refunded: "bg-bjork-raised text-bjork-muted",
  failed: "bg-bjork-error-soft text-bjork-error",
};

type SortKey = "id" | "customer" | "date" | "amount";

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const d = values.map((v, i) => {
    const x = (i / (values.length - 1)) * 100;
    const y = 34 - ((v - min) / range) * 30 - 2;
    return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  return (
    <svg className="mt-2 h-[34px] w-full" viewBox="0 0 100 34" preserveAspectRatio="none">
      <path d={d} fill="none" stroke="var(--color-bjork-accent)" strokeWidth="1.5" />
    </svg>
  );
}

function RevenueChart({ points }: { points: DashboardPoint[] }) {
  const W = 640, H = 220;
  const PAD = { top: 16, right: 12, bottom: 28, left: 52 };
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const maxV = Math.max(...points.map((p) => Math.max(p.current, p.previous))) * 1.1 || 1;
  const x = (i: number) => PAD.left + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / maxV) * innerH;
  const linePath = (key: "current" | "previous") =>
    points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");
  const areaPath = `${linePath("current")} L${x(points.length - 1).toFixed(1)},${PAD.top + innerH} L${x(0).toFixed(1)},${PAD.top + innerH} Z`;
  const labelEvery = Math.max(1, Math.ceil(points.length / 6));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Revenue chart">
      <defs>
        <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--color-bjork-accent)" stopOpacity="0.25" />
          <stop offset="100%" stopColor="var(--color-bjork-accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 1, 2, 3, 4].map((t) => {
        const v = (maxV / 4) * t;
        const yy = y(v);
        return (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={yy} y2={yy} stroke="var(--color-bjork-border)" strokeDasharray={t === 0 ? undefined : "2 4"} />
            <text x={PAD.left - 8} y={yy} dy="0.32em" textAnchor="end" className="fill-bjork-soft text-[11px] tabular-nums">{compact.format(v)}</text>
          </g>
        );
      })}
      {points.map((p, i) => {
        const show = i === points.length - 1 || (i % labelEvery === 0 && points.length - 1 - i >= labelEvery * 0.7);
        if (!show) return null;
        return (
          <text key={p.label} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} className="fill-bjork-soft text-[11px]">{p.tick}</text>
        );
      })}
      <path d={linePath("previous")} fill="none" stroke="var(--color-bjork-soft)" strokeWidth="1.5" strokeDasharray="4 4" strokeLinecap="round" />
      <path d={areaPath} fill="url(#revGrad)" />
      <path d={linePath("current")} fill="none" stroke="var(--color-bjork-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export interface AppDashboardShellProps {
  user?: { name: string; email: string } | null;
  onNewStore?: () => void;
  onOpenEditor?: () => void;
  onLogout?: () => void;
}

export function AppDashboardShell({ user, onNewStore, onOpenEditor, onLogout }: AppDashboardShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [active, setActive] = useState("overview");
  const [range, setRange] = useState<DashboardRange>("30d");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<OrderStatus | "all">("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "date", dir: "desc" });
  const [page, setPage] = useState(0);

  const series = useMemo(() => sampleDashboardSeries(range), [range]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const dir = sort.dir === "asc" ? 1 : -1;
    return DASHBOARD_ORDERS
      .filter((o) => (status === "all" || o.status === status) &&
        (!q || o.customer.toLowerCase().includes(q) || o.id.toLowerCase().includes(q) || o.email.toLowerCase().includes(q)))
      .sort((a, b) => {
        const av = a[sort.key];
        const bv = b[sort.key];
        if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
        return String(av).localeCompare(String(bv)) * dir || a.id.localeCompare(b.id) * -1;
      });
  }, [query, status, sort]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible = rows.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  const activeLabel = [...NAV_MAIN, ...NAV_WORKSPACE].find((i) => i.id === active)?.label ?? "Overview";
  const rangeLong = RANGES.find((r) => r.id === range)?.long ?? "";
  const channelTotal = series.channels.reduce((s, c) => s + c.value, 0);
  const channelMax = Math.max(...series.channels.map((c) => c.value));

  const toggleSort = (key: SortKey) => {
    setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" }));
    setPage(0);
  };

  const exportCsv = () => {
    const csv = ["id,customer,email,status,channel,date,amount", ...rows.map((o) => [o.id, o.customer, o.email, o.status, o.channel, o.date, o.amount].join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "dokkanio-orders.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const navItem = (item: (typeof NAV_MAIN)[number]) => {
    const Icon = item.icon;
    return (
      <button
        key={item.id}
        onClick={() => { setActive(item.id); setDrawerOpen(false); }}
        className={cn(
          "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13.5px] whitespace-nowrap",
          active === item.id ? "bg-bjork-accent-soft font-semibold text-bjork-accent" : "text-bjork-text hover:bg-bjork-raised"
        )}
      >
        <Icon className="size-[18px] shrink-0" />
        {!collapsed && <span className="truncate">{item.label}</span>}
        {!collapsed && item.badge && (
          <span className={cn("ml-auto rounded-full px-1.5 py-0.5 text-[11px] font-semibold", item.badge === "New" ? "bg-bjork-accent-soft text-bjork-accent" : "bg-bjork-accent text-white")}>{item.badge}</span>
        )}
      </button>
    );
  };

  const sidebar = (
    <>
      <div className="mb-3 flex items-center gap-2.5 rounded-lg p-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-bjork-accent text-sm font-bold text-white">D</span>
        {!collapsed && (
          <div className="flex min-w-0 flex-col">
            <b className="truncate text-[13px]">Dokkanio</b>
            <span className="text-[11px] text-bjork-muted">Scale plan</span>
          </div>
        )}
      </div>
      <nav className="flex flex-1 flex-col gap-4 overflow-y-auto">
        <div className="flex flex-col gap-0.5">{NAV_MAIN.map(navItem)}</div>
        <div className="flex flex-col gap-0.5">
          {!collapsed && <p className="px-2.5 pb-1 text-[11px] font-semibold text-bjork-muted">Workspace</p>}
          {NAV_WORKSPACE.map(navItem)}
        </div>
      </nav>
      <div className="mt-2 flex items-center gap-2.5 border-t border-bjork-border pt-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-bjork-accent text-xs font-bold text-white">
          {(user?.email?.[0] || "S").toUpperCase()}
        </span>
        {!collapsed && (
          <div className="flex min-w-0 flex-col">
            <b className="truncate text-[13px]">{user?.name || "Seller"}</b>
            <span className="truncate text-[11px] text-bjork-muted">{user?.email || ""}</span>
          </div>
        )}
      </div>
      <button
        onClick={() => setCollapsed((v) => !v)}
        className="mt-2 flex w-full items-center justify-center rounded-lg border border-bjork-border bg-bjork-surface p-2 text-bjork-muted hover:text-bjork-text"
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? <PanelLeftClose className="size-4 rotate-180" /> : <PanelLeftClose className="size-4" />}
      </button>
      {onOpenEditor && !collapsed && (
        <button onClick={onOpenEditor} className="mt-2 w-full rounded-lg bg-bjork-accent px-3 py-2 text-[13px] font-semibold text-white hover:bg-bjork-accent-hover">
          Open Store Editor
        </button>
      )}
      {onLogout && !collapsed && (
        <button onClick={onLogout} className="mt-1 w-full rounded-lg px-3 py-2 text-[13px] text-bjork-muted hover:text-bjork-text">
          Log out
        </button>
      )}
    </>
  );

  return (
    <div className="flex min-h-screen bg-bjork-bg text-bjork-text">
      {drawerOpen && <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setDrawerOpen(false)} />}
      <aside
        className={cn(
          "sticky top-0 z-40 hidden h-screen shrink-0 flex-col border-r border-bjork-border bg-bjork-panel p-3 transition-[width] duration-200 md:flex",
          collapsed ? "w-16" : "w-[244px]"
        )}
      >
        {sidebar}
      </aside>
      {drawerOpen && (
        <aside className="fixed inset-y-0 left-0 z-40 flex w-[244px] flex-col border-r border-bjork-border bg-bjork-panel p-3 md:hidden">
          <div className="mb-2 flex justify-end">
            <button onClick={() => setDrawerOpen(false)} className="rounded-lg p-1.5 text-bjork-muted hover:text-bjork-text" aria-label="Close navigation"><X className="size-5" /></button>
          </div>
          {sidebar}
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-bjork-border bg-bjork-surface px-3">
          <button onClick={() => setDrawerOpen(true)} className="rounded-lg p-1.5 text-bjork-muted md:hidden" aria-label="Open navigation"><Menu className="size-5" /></button>
          <nav aria-label="Breadcrumb" className="min-w-0">
            <ol className="flex items-center gap-1.5 text-[13px]">
              <li className="hidden text-bjork-muted sm:block">Dokkanio</li>
              <li aria-hidden className="hidden text-bjork-soft sm:block">/</li>
              <li aria-current="page" className="truncate font-medium">{activeLabel}</li>
            </ol>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <label className="relative hidden items-center sm:flex">
              <Search className="pointer-events-none absolute left-2.5 size-[15px] text-bjork-soft" />
              <input
                type="search"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPage(0); }}
                placeholder="Search orders"
                className="h-8 w-[200px] rounded-lg border border-bjork-border bg-bjork-surface pl-8 pr-3 text-[13px] outline-none placeholder:text-bjork-soft focus:border-bjork-accent focus:ring-[3px] focus:ring-bjork-accent-soft"
              />
            </label>
            <button onClick={exportCsv} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-bjork-border bg-bjork-surface px-3 text-[13px] font-medium hover:bg-bjork-raised">
              <Download className="size-4" /> Export
            </button>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-5 px-4 py-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-[-0.02em]">{activeLabel}</h1>
              <p className="mt-1 text-[13px] text-bjork-muted">{rangeLong} · compared with the previous period</p>
            </div>
            <div className="flex items-center gap-2">
              {onNewStore && (
                <button onClick={onNewStore} className="rounded-lg bg-bjork-accent px-4 py-2 text-[13px] font-semibold text-white hover:bg-bjork-accent-hover">New store</button>
              )}
              <div className="inline-flex overflow-hidden rounded-lg border border-bjork-border bg-bjork-surface">
                {RANGES.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => { setRange(r.id); setPage(0); }}
                    className={cn("px-3 py-1.5 text-xs font-semibold", range === r.id ? "bg-bjork-accent text-white" : "text-bjork-muted hover:text-bjork-text")}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <section aria-label="Key metrics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {series.kpis.map((kpi) => {
              const delta = kpi.previous ? ((kpi.value - kpi.previous) / kpi.previous) * 100 : 0;
              const up = delta >= 0;
              const isGood = kpi.lowerIsBetter ? !up : up;
              return (
                <div key={kpi.id} className="rounded-xl border border-bjork-border bg-bjork-surface p-4 shadow-sm">
                  <div className="text-[12.5px] text-bjork-muted">{kpi.label}</div>
                  <div className="mt-1.5 text-2xl font-bold tracking-[-0.02em]">{kpiFormat(kpi.value, kpi.format)}</div>
                  <div className={cn("mt-1 text-xs font-semibold", isGood ? "text-bjork-good" : "text-bjork-error")}>
                    {up ? "▲" : "▼"} {Math.abs(delta).toFixed(1)}%
                  </div>
                  <Sparkline values={kpi.spark} />
                </div>
              );
            })}
          </section>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
            <section className="rounded-xl border border-bjork-border bg-bjork-surface p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[14px] font-semibold">Revenue</h2>
                <span className="text-[12.5px] text-bjork-muted">{money0.format(series.kpis[0].value)}</span>
              </div>
              <RevenueChart points={series.points} />
            </section>
            <section className="rounded-xl border border-bjork-border bg-bjork-surface p-4 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-[14px] font-semibold">Revenue by channel</h2>
                <span className="text-[12.5px] text-bjork-muted">{money0.format(channelTotal)}</span>
              </div>
              <ul className="flex flex-col gap-3.5">
                {series.channels.map((c, i) => (
                  <li key={c.label}>
                    <div className="mb-1.5 flex justify-between text-[12.5px]">
                      <b className="font-medium">{c.label}</b>
                      <span className="text-bjork-muted">{money0.format(c.value)} · {Math.round((c.value / channelTotal) * 100)}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-bjork-raised">
                      <div className="h-full rounded-full bg-bjork-accent" style={{ width: `${(c.value / channelMax) * 100}%`, opacity: 1 - i * 0.14 }} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section className="rounded-xl border border-bjork-border bg-bjork-surface shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4">
              <div className="flex items-baseline gap-2">
                <h2 className="text-[14px] font-semibold">Recent orders</h2>
                <span className="text-[12px] tabular-nums text-bjork-muted">{rows.length}</span>
              </div>
              <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by status">
                {(["all", "paid", "pending", "refunded", "failed"] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => { setStatus(s); setPage(0); }}
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium capitalize",
                      status === s ? "bg-bjork-accent-soft text-bjork-accent" : "text-bjork-muted hover:text-bjork-text"
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="text-left text-[11.5px] uppercase tracking-[0.06em] text-bjork-muted">
                    {([{ key: "id", label: "Order" }, { key: "customer", label: "Customer" }] as { key: SortKey; label: string }[]).map((col) => (
                      <th key={col.key} className="px-3 py-2 font-medium">
                        <button onClick={() => toggleSort(col.key)} className="inline-flex items-center gap-1 uppercase tracking-[0.06em]">
                          {col.label}
                          {sort.key === col.key ? (sort.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ArrowUpDown className="size-3 opacity-50" />}
                        </button>
                      </th>
                    ))}
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Channel</th>
                    <th className="px-3 py-2 font-medium">
                      <button onClick={() => toggleSort("date")} className="inline-flex items-center gap-1 uppercase tracking-[0.06em]">
                        Date
                        {sort.key === "date" ? (sort.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ArrowUpDown className="size-3 opacity-50" />}
                      </button>
                    </th>
                    <th className="px-3 py-2 text-right font-medium">
                      <button onClick={() => toggleSort("amount")} className="inline-flex items-center gap-1 uppercase tracking-[0.06em]">
                        Amount
                        {sort.key === "amount" ? (sort.dir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : <ArrowUpDown className="size-3 opacity-50" />}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((o) => (
                    <tr key={o.id} className="border-t border-bjork-border text-[13px] hover:bg-bjork-bg">
                      <td className="px-3 py-2.5">{o.id}</td>
                      <td className="px-3 py-2.5">
                        <span className="flex flex-col">
                          <b className="font-medium">{o.customer}</b>
                          <span className="text-xs text-bjork-muted">{o.email}</span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize", STATUS_STYLE[o.status])}>{o.status}</span>
                      </td>
                      <td className="px-3 py-2.5">{o.channel}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{orderDate(o.date)}</td>
                      <td className={cn("px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap", o.status === "refunded" && "text-bjork-muted line-through")}>{money2.format(o.amount / 100)}</td>
                    </tr>
                  ))}
                  {visible.length === 0 && (
                    <tr><td colSpan={6} className="px-4 py-10 text-center text-[13px] text-bjork-muted">No orders match. Try another search or clear the filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-bjork-border px-4 py-3 text-xs text-bjork-muted">
              <span>{rows.length === 0 ? "0 results" : `${current * PAGE_SIZE + 1}–${Math.min(rows.length, (current + 1) * PAGE_SIZE)} of ${rows.length}`}</span>
              <div className="flex items-center gap-2">
                <button onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={current === 0} className="rounded-lg border border-bjork-border p-1.5 disabled:opacity-40" aria-label="Previous page"><ChevronLeft className="size-4" /></button>
                <span>Page {current + 1}/{pages}</span>
                <button onClick={() => setPage((p) => p + 1)} disabled={current >= pages - 1} className="rounded-lg border border-bjork-border p-1.5 disabled:opacity-40" aria-label="Next page"><ChevronRight className="size-4" /></button>
              </div>
            </div>
          </section>
        </main>
      </div>
    </div>
  );
}

export default AppDashboardShell;
