import { useState } from "react";
import Landing from "@/pages/Landing";
import AppDashboardShell from "@/components/ui/app-dashboard-shell";
import StoreEditor from "@/components/StoreEditor";
import { loadUser, type User } from "@/components/AuthModal";

type View = "landing" | "dashboard" | "editor";

export default function App() {
  const [view, setView] = useState<View>("landing");
  const [user, setUser] = useState<User | null>(loadUser);

  const logout = () => {
    localStorage.removeItem("dk-builder-user");
    setUser(null);
    setView("landing");
  };

  if (view === "dashboard") {
    return (
      <AppDashboardShell
        user={user ? { name: user.email, email: user.email } : null}
        onNewStore={() => setView("editor")}
        onOpenEditor={() => setView("editor")}
        onLogout={logout}
      />
    );
  }

  if (view === "editor") {
    return <StoreEditor onBack={() => setView(user ? "dashboard" : "landing")} />;
  }

  return (
    <Landing
      user={user}
      onUserChange={setUser}
      onOpenDashboard={() => setView("dashboard")}
      onOpenEditor={() => setView("editor")}
    />
  );
}
