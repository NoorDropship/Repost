import { useState } from "react";
import { ArrowLeft } from "lucide-react";

const themes = [
  { id: "midnight", name: "Midnight", description: "Dark premium storefront", colors: ["#111827", "#1f2937"], font: "Inter" },
  { id: "sunset", name: "Sunset", description: "Warm boutique look", colors: ["#7c2d12", "#ea580c"], font: "Playfair Display" },
  { id: "ocean", name: "Ocean", description: "Clean coastal store", colors: ["#0f766e", "#0891b2"], font: "Inter" },
];

const templates = [
  { id: "landing", name: "Landing", description: "Hero + products + FAQ" },
  { id: "catalog", name: "Catalog", description: "Grid-first shopping" },
  { id: "editorial", name: "Editorial", description: "Story-led layout" },
];

const fonts = [
  { id: "Inter", name: "Inter", family: "Inter" },
  { id: "Playfair Display", name: "Playfair Display", family: "Playfair Display" },
  { id: "Hind Siliguri", name: "Hind Siliguri", family: "Hind Siliguri" },
];

interface StoreConfig {
  theme: string;
  template: string;
  font: string;
  accent: string;
  name: string;
}

const DEFAULT_STORE: StoreConfig = {
  theme: "midnight",
  template: "landing",
  font: "Inter",
  accent: "#6758df",
  name: "My Dokkanio Store",
};

function loadStore(): StoreConfig {
  try {
    const raw = localStorage.getItem("dk-builder-store");
    if (raw) return { ...DEFAULT_STORE, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return DEFAULT_STORE;
}

export function StoreEditor({ onBack }: { onBack?: () => void }) {
  const [store, setStore] = useState<StoreConfig>(loadStore);
  const [note, setNote] = useState("");

  const update = (patch: Partial<StoreConfig>) => setStore((s) => ({ ...s, ...patch }));

  const save = () => {
    localStorage.setItem("dk-builder-store", JSON.stringify(store));
    setNote("Saved locally in demo mode.");
  };

  const theme = themes.find((t) => t.id === store.theme) ?? themes[0];

  const field = "w-full rounded-lg border border-bjork-border bg-bjork-surface px-3 py-2 text-sm text-bjork-text outline-none focus:border-bjork-accent";
  const label = "flex flex-col gap-1.5 text-[13px] font-semibold";

  return (
    <div className="min-h-screen bg-bjork-bg p-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-5 flex items-center gap-3">
          {onBack && (
            <button onClick={onBack} className="inline-flex items-center gap-1.5 rounded-lg border border-bjork-border bg-bjork-surface px-3 py-2 text-[13px] font-medium hover:bg-bjork-raised">
              <ArrowLeft className="size-4" /> Dashboard
            </button>
          )}
          <h1 className="text-xl font-bold">Store Editor</h1>
        </div>
        <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
          <div className="flex flex-col gap-4 rounded-xl border border-bjork-border bg-bjork-surface p-5 shadow-sm">
            <label className={label}>Theme
              <select className={field} value={store.theme} onChange={(e) => update({ theme: e.target.value })}>
                {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className={label}>Template
              <select className={field} value={store.template} onChange={(e) => update({ template: e.target.value })}>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <label className={label}>Font
              <select className={field} value={store.font} onChange={(e) => update({ font: e.target.value })}>
                {fonts.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </label>
            <label className={label}>Accent
              <input type="color" className="h-10 w-full cursor-pointer rounded-lg border border-bjork-border bg-bjork-surface p-1" value={store.accent} onChange={(e) => update({ accent: e.target.value })} />
            </label>
            <label className={label}>Store name
              <input type="text" className={field} value={store.name} onChange={(e) => update({ name: e.target.value })} />
            </label>
            <button onClick={save} className="rounded-lg bg-bjork-accent px-4 py-2.5 text-sm font-semibold text-white hover:bg-bjork-accent-hover">Save store</button>
            {note && <p className="text-xs text-bjork-muted">{note}</p>}
          </div>
          <div className="min-h-[560px] rounded-xl border border-bjork-border bg-bjork-surface p-4 shadow-sm">
            <div
              className="flex h-full min-h-[520px] flex-col justify-center rounded-lg p-8 text-white"
              style={{
                background: `linear-gradient(145deg, ${theme.colors[0]}, ${theme.colors[1]})`,
                fontFamily: store.font,
              }}
            >
              <h2 className="m-0 text-3xl font-bold" style={{ color: store.accent }}>{store.name}</h2>
              <p className="mt-3 max-w-md text-sm opacity-80">Launch your online store with Dokkanio. Free hosting and Cash on Delivery across all 64 districts.</p>
              <span className="mt-6 inline-block w-fit rounded-lg px-4 py-2.5 text-sm font-semibold text-white" style={{ background: store.accent }}>Shop now</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default StoreEditor;
