import { useState } from "react";
import { X } from "lucide-react";

export interface User {
  id: string;
  email: string;
}

export function loadUser(): User | null {
  try {
    const raw = localStorage.getItem("dk-builder-user");
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return null;
}

export function AuthModal({ onClose, onLogin }: { onClose: () => void; onLogin: (user: User) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onLogin({ id: "demo-user", email });
  };

  const field = "w-full rounded-lg border border-bjork-border bg-bjork-surface px-3 py-2.5 text-sm outline-none focus:border-bjork-accent";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4" onClick={onClose}>
      <div className="w-full max-w-sm rounded-2xl border border-bjork-border bg-bjork-surface p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{mode === "signup" ? "Create account" : "Login"}</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-bjork-muted hover:text-bjork-text" aria-label="Close"><X className="size-5" /></button>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-3">
          {mode === "signup" && (
            <label className="flex flex-col gap-1.5 text-[13px] font-semibold">Store name
              <input className={field} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
          )}
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold">Email
            <input type="email" required className={field} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5 text-[13px] font-semibold">Password
            <input type="password" required className={field} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button type="submit" className="mt-1 rounded-lg bg-bjork-accent px-4 py-2.5 text-sm font-semibold text-white hover:bg-bjork-accent-hover">
            {mode === "signup" ? "Sign up" : "Login"}
          </button>
        </form>
        <div className="mt-4 flex items-center justify-between text-[13px]">
          <button onClick={() => setMode(mode === "signup" ? "login" : "signup")} className="font-medium text-bjork-accent">
            {mode === "signup" ? "Already have an account? Login" : "Need an account? Sign up"}
          </button>
          <button onClick={() => onLogin({ id: "demo-user", email: "demo@dokkanio.com" })} className="text-bjork-muted hover:text-bjork-text">Try demo</button>
        </div>
        <p className="mt-3 text-xs text-bjork-muted">Demo mode works without a backend. Connect Supabase for live auth.</p>
      </div>
    </div>
  );
}

export default AuthModal;
