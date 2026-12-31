import { useState } from "react";
import { PrismaHero } from "@/components/ui/prisma-hero";
import { ParallaxComponent } from "@/components/ui/parallax-scrolling";
import { AuthModal, loadUser, type User } from "@/components/AuthModal";

interface LandingProps {
  user: User | null;
  onUserChange: (user: User | null) => void;
  onOpenDashboard: () => void;
  onOpenEditor: () => void;
}

const features = [
  { img: "./products/build-clothing.png", title: "Clothing stores", text: "Beautiful storefronts for fashion and apparel." },
  { img: "./products/build-furniture.png", title: "Furniture stores", text: "Showcase furniture with live pricing." },
  { img: "./products/build-electronics.png", title: "Electronics stores", text: "Sell gadgets with COD across Bangladesh." },
];

export default function Landing({ user, onUserChange, onOpenDashboard, onOpenEditor }: LandingProps) {
  const [authOpen, setAuthOpen] = useState(false);

  return (
    <div className="bg-[#05070a]">
      <div className="fixed right-4 top-4 z-50 flex items-center gap-2">
        {user ? (
          <>
            <button onClick={onOpenDashboard} className="rounded-full bg-white/10 px-4 py-2 text-xs font-semibold text-white backdrop-blur hover:bg-white/20">
              {user.email} · Dashboard
            </button>
            <button onClick={onOpenEditor} className="rounded-full bg-bjork-accent px-4 py-2 text-xs font-semibold text-white hover:bg-bjork-accent-hover">
              Store Editor
            </button>
          </>
        ) : (
          <button onClick={() => setAuthOpen(true)} className="rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-900 shadow-lg hover:scale-105 transition">
            Login / Signup
          </button>
        )}
      </div>

      <PrismaHero />
      <ParallaxComponent />

      <section className="bg-[#05070a] px-4 py-20 text-white">
        <div className="mx-auto max-w-5xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-bjork-accent">02 — Build</p>
          <h2 className="mt-4 text-4xl font-bold leading-tight sm:text-5xl">
            Build &amp; scale on <span className="italic text-bjork-accent">Dokkanio</span> in 60 seconds
          </h2>
          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="overflow-hidden rounded-2xl border border-white/10 bg-white/5">
                <img src={f.img} alt={f.title} className="h-44 w-full object-cover" loading="lazy" />
                <div className="p-4 text-left">
                  <h3 className="font-semibold">{f.title}</h3>
                  <p className="mt-1 text-sm text-white/60">{f.text}</p>
                </div>
              </div>
            ))}
          </div>
          <button
            onClick={() => (user ? onOpenEditor() : setAuthOpen(true))}
            className="mt-12 rounded-full bg-bjork-accent px-8 py-3.5 font-semibold text-white hover:bg-bjork-accent-hover"
          >
            Create Your Free Store
          </button>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-[#05070a] px-4 py-8 text-center text-xs text-white/40">
        <p>DOKKANIO — Shopify for Bangladesh · Free hosting · Cash on Delivery · 64 districts</p>
      </footer>

      {authOpen && (
        <AuthModal
          onClose={() => setAuthOpen(false)}
          onLogin={(u) => {
            localStorage.setItem("dk-builder-user", JSON.stringify(u));
            onUserChange(u);
            setAuthOpen(false);
            onOpenDashboard();
          }}
        />
      )}
    </div>
  );
}

export { loadUser };
