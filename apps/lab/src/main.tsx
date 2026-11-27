import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { LabProvider } from "./state.js";
import { CuteGhost, Pumpkin, Scenery } from "./components/scenery.js";
import { LabPage } from "./pages/Lab.js";
import { ChamberPage } from "./pages/Chamber.js";
import { BestiaryPage } from "./pages/Bestiary.js";
import { TrapPage } from "./pages/Trap.js";
import { WardPage } from "./pages/Ward.js";
import { ATLAS } from "./data.js";

// Inventory-slot icons for each stage (decorative: every slot also has a text label).
const I = {
  trap: <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="8" width="14" height="13" rx="3" fill="#ffd166" stroke="#150d2b" strokeWidth="2" /><path d="M8 8V6a4 4 0 0 1 8 0v2" fill="none" stroke="#150d2b" strokeWidth="2" /><circle cx="12" cy="14.5" r="2.5" fill="#ff8a1f" /></svg>,
  bestiary: <CuteGhost size={24} />,
  lab: <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6v5l5 9a3 3 0 0 1-2.6 4.5H6.6A3 3 0 0 1 4 17l5-9z" fill="#5ed6a4" stroke="#150d2b" strokeWidth="2" strokeLinejoin="round" /><path d="M7 15h10" stroke="#150d2b" strokeWidth="2" /></svg>,
  chamber: <Pumpkin size={24} />,
  ward: <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z" fill="#a585ff" stroke="#150d2b" strokeWidth="2" strokeLinejoin="round" /><path d="M8.5 12l2.5 2.5 4.5-5" fill="none" stroke="#150d2b" strokeWidth="2.2" strokeLinecap="round" /></svg>,
};

const ROUTES = [
  { path: "/trap", label: "Trap", stage: "1", icon: I.trap, el: () => <TrapPage /> },
  { path: "/bestiary", label: "Bestiary", stage: "2", icon: I.bestiary, el: () => <BestiaryPage /> },
  { path: "/lab", label: "Laboratory", stage: "3", icon: I.lab, el: () => <LabPage /> },
  { path: "/chamber", label: "Chamber", stage: "4–5", icon: I.chamber, el: () => <ChamberPage /> },
  { path: "/ward", label: "Ward", stage: "6", icon: I.ward, el: () => <WardPage /> },
] as const;

const current = () => {
  const p = location.hash.replace(/^#/, "") || "/lab";
  return ROUTES.find((r) => r.path === p) ?? ROUTES[2];
};

function App() {
  const [route, setRoute] = useState(current);
  useEffect(() => {
    const on = () => {
      setRoute(current());
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return (
    <>
    <Scenery />
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#/lab" aria-label="GHOST TRAP haunted lab, home">
          <CuteGhost size={44} className="drift" />
          <span className="word">Ghost Trap</span>
          <span className="ribbon tails">Haunted Lab</span>
        </a>
        <nav className="nav" aria-label="Stages">
          {ROUTES.map((r) => (
            <a key={r.path} href={`#${r.path}`} aria-current={route.path === r.path ? "page" : undefined}>
              {r.icon}
              <span className="stage">{r.stage}</span>
              {r.label}
            </a>
          ))}
        </nav>
        <span className="simlabel" title="Every run in this tab executes on a virtual clock with a seeded PRNG; nothing touches a real network except the Trapper's probes.">deterministic simulation lab · virtual clock</span>
      </header>
      {ATLAS.errors.length > 0 && <p className="error small">Specimens that failed validation and are hidden: {ATLAS.errors.join(" · ")}</p>}
      <main id="main" tabIndex={-1}>{route.el()}</main>
      <footer className="foot">
        Pass / fail here is decided only by each app's deterministic invariants, never by a model. HauntBench bugs are planted and disclosed. For your own app, use the
        Playwright CLI (<code>npx ghost-trap release</code>). Code MIT · GhostAtlas specimens CC-BY-4.0.
      </footer>
    </div>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LabProvider>
      <App />
    </LabProvider>
  </StrictMode>,
);
